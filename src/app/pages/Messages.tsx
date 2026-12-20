import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  Hash, Search, Plus, Smile, MessageSquare, Bot, Code2,
  Menu, X, Palette, ExternalLink, Check, Lock, Bell, BellOff, Sparkles, FileText, Target,
  PanelLeftClose, PanelLeftOpen, ChevronDown, Users
} from 'lucide-react';
import EmojiPicker, { EmojiClickData, Theme } from 'emoji-picker-react';
import { supabase } from '../../lib/supabaseClient';
import { useAuth } from '../../context/AuthContext';
import { useTheme, type ChatWallpaper } from '../../context/ThemeContext';
import {
  CHAT_TEXT_THEME_OPTIONS,
  CHAT_WALLPAPER_OPTIONS,
  type ChatWallpaperOption,
  getChatWallpaperSurface,
  isChatWallpaper,
  isValidChatWallpaperUrl,
} from '../../lib/chatThemes';
import { useTyping } from '../../hooks/useTyping';
import { useOnlineUsers } from '../../hooks/useOnlineUsers';
import {
  useDoNotDisturb,
  isDndCurrentlyActive,
  shouldSuppressDndNotification,
} from '../../lib/dnd';
import TypingIndicator from '../components/TypingIndicator';
import ChatFileButton from '../components/ChatFileButton';
import ChatVoiceRecorder from '../components/ChatVoiceRecorder';
import CircularGallery, { type GalleryItem } from '../components/ui/CircularGallery';
import MessageBubble from '../components/MessageBubble';
import TeamChatAssistant from '../components/TeamChatAssistant';
import {
  containsCodeSnippet,
  getAiChatResponseText,
  getTeamChatAssistantMentionPrompt,
  getTeamChatCodeHandoffPrompt,
  isAiChatResponse,
} from '../../lib/teamChatAssistant';
import { getPersonalOpenRouterKeyStorageKey, setTeamChatCodeHandoff } from '../../lib/teamChatCodeHandoff';
import { triggerHaptic } from '../../lib/haptics';
import { toast } from 'sonner';
import './Messages.css';
import SwipeToast from '../components/ui/SwipeToast';
import FoldSend from '../components/ui/FoldSend';

const CHAT_WALLPAPER_PREVIEW_PALETTES: Partial<
  Record<ChatWallpaperOption['id'], { start: string; end: string; accent: string; pattern: 'dots' | 'grid' | 'none' }>
> = {
  default: { start: '#c9f3e5', end: '#d9f2f5', accent: '#0f766e', pattern: 'dots' },
  whatsapp: { start: '#efeae2', end: '#dce8df', accent: '#128c7e', pattern: 'dots' },
  telegram: { start: '#8ecaf3', end: '#234a78', accent: '#ffffff', pattern: 'none' },
  cyberpunk: { start: '#090816', end: '#211532', accent: '#ec4899', pattern: 'grid' },
  'subtle-grid': { start: '#f1f5f9', end: '#e2e8f0', accent: '#64748b', pattern: 'grid' },
  dots: { start: '#e0e7ff', end: '#f8fafc', accent: '#4f46e5', pattern: 'dots' },
  gradient: { start: '#4f46e5', end: '#ec4899', accent: '#ffffff', pattern: 'none' },
  minimal: { start: '#f3f4f6', end: '#ffffff', accent: '#64748b', pattern: 'none' },
};

const createWallpaperPreview = (option: ChatWallpaperOption): string => {
  const palette = CHAT_WALLPAPER_PREVIEW_PALETTES[option.id] || {
    start: '#334155',
    end: '#0f172a',
    accent: '#e2e8f0',
    pattern: 'none' as const,
  };
  const pattern =
    palette.pattern === 'dots'
      ? `<pattern id="wallpaper-pattern" width="36" height="36" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="2" fill="${palette.accent}" fill-opacity=".24"/></pattern>`
      : palette.pattern === 'grid'
      ? `<pattern id="wallpaper-pattern" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M48 0H0V48" fill="none" stroke="${palette.accent}" stroke-opacity=".2" stroke-width="2"/></pattern>`
      : '';
  const patternLayer = pattern ? '<rect width="800" height="600" fill="url(#wallpaper-pattern)"/>' : '';
  const image = `
    <svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
      <defs>
        <linearGradient id="wallpaper-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop stop-color="${palette.start}"/>
          <stop offset="1" stop-color="${palette.end}"/>
        </linearGradient>
        ${pattern}
      </defs>
      <rect width="800" height="600" fill="url(#wallpaper-gradient)"/>
      ${patternLayer}
      <rect x="54" y="106" width="300" height="130" rx="26" fill="#fff" fill-opacity=".78"/>
      <rect x="82" y="143" width="190" height="12" rx="6" fill="#64748b" fill-opacity=".35"/>
      <rect x="82" y="170" width="236" height="12" rx="6" fill="#64748b" fill-opacity=".2"/>
      <rect x="420" y="335" width="326" height="142" rx="26" fill="${palette.accent}" fill-opacity=".86"/>
      <rect x="448" y="374" width="214" height="12" rx="6" fill="#fff" fill-opacity=".88"/>
      <rect x="448" y="402" width="260" height="12" rx="6" fill="#fff" fill-opacity=".56"/>
      <circle cx="694" cy="443" r="8" fill="#fff" fill-opacity=".78"/>
    </svg>
  `.trim();
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(image)}`;
};

const CHAT_WALLPAPER_GALLERY_ITEMS: GalleryItem[] = CHAT_WALLPAPER_OPTIONS.map((option) => ({
  id: option.id,
  image: option.imageUrl || createWallpaperPreview(option),
  text: option.name,
  description: option.desc,
  alt: `${option.name} chat wallpaper`,
}));

interface Message {
  id: string;
  content: string;
  user_id: string;
  created_at: string;
  file_url?: string;
  file_type?: string;
  is_edited?: boolean;
  reply_count?: number;
  user?: { name: string; avatar: string };
  message_reactions?: { id: string; emoji: string; user_id: string }[];
}

interface TeamUser {
  id: string;
  name: string;
  avatar: string;
  email: string;
  role: string;
  do_not_disturb?: boolean;
  dnd_until?: string | null;
}

interface Channel {
  id: string;
  name: string;
  description?: string;
  is_private?: boolean;
  created_by?: string | null;
  last_message?: string;
  unread_count?: number;
}

const DEFAULT_CHANNELS: Channel[] = [
  { id: 'room_1', name: 'general', description: 'Company-wide discussion and updates' },
  { id: 'room_dev', name: 'development', description: 'Tech stack, architecture and bug tracking' },
  { id: 'room_design', name: 'design', description: 'UI and UX specs, Figma boards and creative work' },
  { id: 'room_random', name: 'random', description: 'Coffee chats, memes and watercooler conversations' },
];

function isTeamUserDndActive(member: Pick<TeamUser, 'do_not_disturb' | 'dnd_until'>): boolean {
  if (!member.do_not_disturb) return false;
  return isDndCurrentlyActive({
    enabled: Boolean(member.do_not_disturb),
    until: member.dnd_until ?? null,
  });
}

export default function Messages() {
  const { user } = useAuth();
  const {
    theme,
    themeMode,
    accentColor,
    chatWallpaper,
    customWallpaperUrl,
    chatTextTheme,
    setChatTextTheme,
    reduceMotion,
  } = useTheme();
  const isSkyLight = themeMode === 'sky-light';
  const isAquaDark = themeMode === 'aqua-dark';
  const navigate = useNavigate();
  const { roomId } = useParams<{ roomId: string }>();
  const currentRoomId = roomId || 'room_1';

  const onlineUserIds = useOnlineUsers();
  const { dndState } = useDoNotDisturb(user?.id);
  const dndRef = useRef(dndState);

  useEffect(() => {
    dndRef.current = dndState;
  }, [dndState]);

  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [users, setUsers] = useState<TeamUser[]>([]);
  const [channels, setChannels] = useState<Channel[]>(DEFAULT_CHANNELS);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const [lastMessagePreviews, setLastMessagePreviews] = useState<Record<string, string>>({});
  const [mutedRooms, setMutedRooms] = useState<Record<string, boolean>>({});
  const [activeWallpaper, setActiveWallpaper] = useState(chatWallpaper);
  const [activeWallpaperUrl, setActiveWallpaperUrl] = useState(customWallpaperUrl);
  const activeWallpaperSurface = getChatWallpaperSurface(activeWallpaper, activeWallpaperUrl);
  const activeWallpaperGalleryIndex = CHAT_WALLPAPER_OPTIONS.findIndex(
    (option) => option.id === activeWallpaper
  );
  const [isCurrentRoomMuted, setIsCurrentRoomMuted] = useState(false);
  const [newChannelIsPrivate, setNewChannelIsPrivate] = useState(false);
  const [inviteeIds, setInviteeIds] = useState<string[]>([]);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
  const [isChannelLoading, setIsChannelLoading] = useState(false);

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarCompact, setIsSidebarCompact] = useState(
    () => localStorage.getItem('pf_messages_sidebar_compact') === 'true'
  );
  const [isSidebarHidden, setIsSidebarHidden] = useState(false);
  const [isChannelsCollapsed, setIsChannelsCollapsed] = useState(
    () => localStorage.getItem('pf_messages_channels_collapsed') === 'true'
  );
  const [isDirectMessagesCollapsed, setIsDirectMessagesCollapsed] = useState(
    () => localStorage.getItem('pf_messages_direct_messages_collapsed') === 'true'
  );
  const [isChatMenuOpen, setIsChatMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [messageSearchQuery, setMessageSearchQuery] = useState('');
  const [messageView, setMessageView] = useState<'all' | 'files' | 'decisions'>('all');
  const [isDecisionDraft, setIsDecisionDraft] = useState(false);
  const [isMessageSearchOpen, setIsMessageSearchOpen] = useState(false);
  const [newMessageCount, setNewMessageCount] = useState(0);
  const [showInputEmojiPicker, setShowInputEmojiPicker] = useState(false);
  const [isAddChannelOpen, setIsAddChannelOpen] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelDesc, setNewChannelDesc] = useState('');
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);
  const [assistantMentionPrompt, setAssistantMentionPrompt] = useState<string | null>(null);
  const [assistantMentionRoom, setAssistantMentionRoom] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesListRef = useRef<HTMLDivElement>(null);
  const isAtLatestRef = useRef(true);
  const previousMessageCountRef = useRef(0);
  const emojiPickerRef = useRef<HTMLDivElement>(null);
  const sidebarSearchRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const chatMenuRef = useRef<HTMLDivElement>(null);
  const chatMenuButtonRef = useRef<HTMLButtonElement>(null);
  const assistantButtonRef = useRef<HTMLButtonElement>(null);
  const assistantHandoffKeyRef = useRef<{ userId: string; apiKey: string; expiresAt: number } | null>(null);
  const oldestMessageAtRef = useRef<string | null>(null);
  const fetchRequestIdRef = useRef(0);
  const isCurrentRoomMutedRef = useRef(false);
  const { typingUsers, broadcastTyping } = useTyping(currentRoomId);
  const closeAssistant = useCallback(() => {
    setIsAssistantOpen(false);
    window.requestAnimationFrame(() => assistantButtonRef.current?.focus());
  }, []);

  useEffect(() => {
    isCurrentRoomMutedRef.current = isCurrentRoomMuted;
  }, [isCurrentRoomMuted]);

  useEffect(() => {
    localStorage.setItem('pf_messages_sidebar_compact', String(isSidebarCompact));
  }, [isSidebarCompact]);

  useEffect(() => {
    localStorage.setItem('pf_messages_channels_collapsed', String(isChannelsCollapsed));
  }, [isChannelsCollapsed]);

  useEffect(() => {
    localStorage.setItem('pf_messages_direct_messages_collapsed', String(isDirectMessagesCollapsed));
  }, [isDirectMessagesCollapsed]);

  useEffect(() => {
    setAssistantMentionPrompt(null);
    setAssistantMentionRoom(null);
  }, [currentRoomId]);

  useEffect(() => {
    assistantHandoffKeyRef.current = null;
  }, [user?.id]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (emojiPickerRef.current && !emojiPickerRef.current.contains(e.target as Node)) {
        setShowInputEmojiPicker(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isChatMenuOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (chatMenuRef.current && !chatMenuRef.current.contains(event.target as Node)) {
        setIsChatMenuOpen(false);
        setIsMessageSearchOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsChatMenuOpen(false);
        setIsMessageSearchOpen(false);
        chatMenuButtonRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isChatMenuOpen]);

  useEffect(() => {
    let active = true;
    const loadChannels = async () => {
      const saved = localStorage.getItem('projectflow_channels');
      let localChannels: Channel[] = DEFAULT_CHANNELS;
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) localChannels = parsed;
        } catch (error) {
          console.error('Could not parse locally saved channels:', error);
        }
      }

      const { data, error } = await supabase
        .from('workspace_channels')
        .select('id, name, description, is_private, created_by')
        .order('created_at', { ascending: true });
      if (!active) return;
      if (error) {
        console.warn('Shared channels unavailable; using this browser’s saved channels. Apply the collaboration migration to enable shared channels.', error);
        setChannels(localChannels);
        return;
      }

      const sharedChannels = (data || []) as Channel[];
      const sharedIds = new Set(sharedChannels.map((channel) => channel.id));
      const legacyChannels = localChannels.filter(
        (channel) => !sharedIds.has(channel.id) && !channel.is_private && /^room_[a-z0-9-]+$/.test(channel.id)
      );
      if (user?.id && legacyChannels.length) {
        const { data: migratedLegacyChannels, error: legacyError } = await supabase
          .from('workspace_channels')
          .upsert(
            legacyChannels.map((channel) => ({
              id: channel.id,
              name: channel.name,
              description: channel.description || '',
              is_private: false,
              created_by: user.id,
            })),
            { onConflict: 'id', ignoreDuplicates: true }
          )
          .select('id, name, description, is_private, created_by');
        if (legacyError) {
          console.warn('Some browser-local channels could not be migrated to the shared workspace:', legacyError);
        } else {
          sharedChannels.push(...((migratedLegacyChannels || []) as Channel[]));
        }
      }
      const migratedIds = new Set(sharedChannels.map((channel) => channel.id));
      const remainingLocalChannels = legacyChannels.filter((channel) => !migratedIds.has(channel.id));
      setChannels([...sharedChannels, ...remainingLocalChannels]);
      if (user?.id) {
        const { data: unreadData, error: unreadError } = await supabase.rpc('workspace_unread_counts');
        if (unreadError) {
          console.warn('Unread chat counts are unavailable until the collaboration migration is applied.', unreadError);
        } else if (active) {
          const counts: Record<string, number> = {};
          (unreadData || []).forEach((row: { room_id: string; unread_count: number }) => {
            counts[row.room_id] = Number(row.unread_count) || 0;
          });
          setUnreadCounts(counts);
        }

        const { data: preferenceData, error: preferenceError } = await supabase
          .from('workspace_channel_preferences')
          .select('channel_id, is_muted')
          .eq('user_id', user.id)
          .eq('is_muted', true);
        if (preferenceError) {
          console.warn('Muted conversation preferences are unavailable until the collaboration migration is applied.', preferenceError);
        } else if (active) {
          const muted: Record<string, boolean> = {};
          (preferenceData || []).forEach((preference: { channel_id: string; is_muted: boolean }) => {
            muted[preference.channel_id] = preference.is_muted;
          });
          setMutedRooms(muted);
        }

        const { data: previewData, error: previewError } = await supabase.rpc('workspace_channel_previews');
        if (previewError) {
          console.warn('Chat previews are unavailable until the collaboration migration is applied.', previewError);
        } else if (active) {
          const previews: Record<string, string> = {};
          (previewData || []).forEach((row: { room_id: string; last_message: string }) => {
            previews[row.room_id] = row.last_message || '';
          });
          setLastMessagePreviews(previews);
          setChannels((current) => current.map((channel) => ({
            ...channel,
            last_message: previews[channel.id] || '',
          })));
        }
      }
    };
    loadChannels();
    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    const loadRoomPreferences = async () => {
      const { data, error } = await supabase
        .from('workspace_channel_preferences')
        .select('wallpaper, wallpaper_url, is_muted')
        .eq('channel_id', currentRoomId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (!active) return;
      if (error) {
        console.warn('Per-conversation chat settings are unavailable. Check that the chat wallpaper migration has been applied.', error);
        setActiveWallpaper(chatWallpaper);
        setActiveWallpaperUrl(customWallpaperUrl);
        setIsCurrentRoomMuted(false);
        return;
      }
      setActiveWallpaper(isChatWallpaper(data?.wallpaper) ? data.wallpaper : chatWallpaper);
      setActiveWallpaperUrl(
        typeof data?.wallpaper_url === 'string' && isValidChatWallpaperUrl(data.wallpaper_url)
          ? data.wallpaper_url.trim()
          : customWallpaperUrl
      );
      setIsCurrentRoomMuted(data?.is_muted || false);
      setMutedRooms((current) => ({ ...current, [currentRoomId]: data?.is_muted || false }));
    };
    loadRoomPreferences();
    return () => {
      active = false;
    };
  }, [currentRoomId, user?.id, chatWallpaper, customWallpaperUrl]);

  useEffect(() => {
    let active = true;
    async function fetchUsers() {
      const { data, error } = await (
        supabase as unknown as {
          from: (relation: string) => {
            select: (columns: string) => Promise<{
              data: Record<string, unknown>[] | null;
              error: { message?: string } | null;
            }>;
          };
        }
      )
        .from('user_profiles')
        .select('id, name, avatar, email, role, do_not_disturb, dnd_until');
      if (error) {
        console.warn('Could not load workspace member profiles:', error);
        return;
      }
      if (!active || !data) return;

      const normalizedUsers: TeamUser[] = data.map((profile) => ({
        id: String(profile.id || ''),
        name: typeof profile.name === 'string' && profile.name ? profile.name : 'User',
        avatar: typeof profile.avatar === 'string' && profile.avatar ? profile.avatar : '/pfp.jpg',
        email: typeof profile.email === 'string' ? profile.email : '',
        role: typeof profile.role === 'string' && profile.role ? profile.role : 'Member',
        do_not_disturb: Boolean(profile.do_not_disturb),
        dnd_until: typeof profile.dnd_until === 'string' ? profile.dnd_until : null,
      }));
      setUsers(normalizedUsers);
    }
    const handleProfileUpdated = () => void fetchUsers();
    void fetchUsers();

    const usersChannel = supabase
      .channel('messages_page_users_dnd_sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'users' },
        handleProfileUpdated
      )
      .subscribe();

    window.addEventListener('user-profile-updated', handleProfileUpdated);
    window.addEventListener('pf-dnd-updated', handleProfileUpdated);
    return () => {
      active = false;
      void supabase.removeChannel(usersChannel);
      window.removeEventListener('user-profile-updated', handleProfileUpdated);
      window.removeEventListener('pf-dnd-updated', handleProfileUpdated);
    };
  }, [user?.id]);

  useEffect(() => {
    setMessages([]);
    previousMessageCountRef.current = 0;
    isAtLatestRef.current = true;
    setNewMessageCount(0);
    setMessageSearchQuery('');
    setMessageView('all');
    setIsDecisionDraft(false);
    setIsChatMenuOpen(false);
    setIsMessageSearchOpen(false);
    setHasOlderMessages(false);
    oldestMessageAtRef.current = null;
    fetchMessages(true, '');
    void (async () => {
      await markRoomRead();
      const { data: refreshedUnread, error: unreadError } = await supabase.rpc('workspace_unread_counts');
      if (!unreadError) {
        const refreshedCounts: Record<string, number> = {};
        (refreshedUnread || []).forEach((row: { room_id: string; unread_count: number }) => {
          refreshedCounts[row.room_id] = Number(row.unread_count) || 0;
        });
        setUnreadCounts((current) => ({ ...current, ...refreshedCounts, [currentRoomId]: 0 }));
      }
    })();

    const channel = supabase
      .channel(`chat_${currentRoomId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages', filter: `room_id=eq.${currentRoomId}` },
        (payload) => {
          handleMessageChange(payload);
          if (payload.eventType === 'INSERT' && payload.new.user_id !== user?.id && !isCurrentRoomMutedRef.current) {
            triggerHaptic('tap');
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'message_reactions' },
        () => fetchMessages(true, messageSearchQuery)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentRoomId]);

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`workspace_unread_${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
        const message = payload.new as Message & { room_id: string };
        if (!message.room_id || message.user_id === user.id || message.room_id === currentRoomId) return;
        const preview = isAiChatResponse(message.content, message.file_type)
          ? `ProjectFlow AI: ${getAiChatResponseText(message.content)}`
          : message.content || '';
        setLastMessagePreviews((current) => ({ ...current, [message.room_id]: preview }));
        setUnreadCounts((current) => ({
          ...current,
          [message.room_id]: (current[message.room_id] || 0) + 1,
        }));
        const isDirectMention =
          typeof user.name === 'string' &&
          user.name.trim().length > 0 &&
          new RegExp(`@${user.name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(
            message.content || ''
          );
        if (
          !mutedRooms[message.room_id] &&
          !shouldSuppressDndNotification(dndRef.current, { isDirectMention })
        ) {
          const roomName = channels.find((item) => item.id === message.room_id)?.name;
          toast(`${roomName ? `#${roomName}` : 'New direct message'}: ${preview}`);
        }
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, user?.name, currentRoomId, mutedRooms, channels]);

  useEffect(() => {
    if (!isMessageSearchOpen) return;
    const timer = window.setTimeout(() => {
      fetchMessages(true, messageSearchQuery);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [messageSearchQuery, isMessageSearchOpen, currentRoomId]);

  useEffect(() => {
    if (messages.length > previousMessageCountRef.current) {
      const addedCount = messages.length - previousMessageCountRef.current;
      if (isAtLatestRef.current) {
        messagesEndRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
        setNewMessageCount(0);
      } else {
        setNewMessageCount((count) => count + addedCount);
      }
    }
    previousMessageCountRef.current = messages.length;
  }, [messages.length, reduceMotion]);

  const handleMessageChange = async (payload: any) => {
    if (payload.eventType === 'INSERT') {
      const { data: userData, error: userError } = await supabase
        .from('user_profiles')
        .select('name, avatar')
        .eq('id', payload.new.user_id)
        .single();
      if (userError) {
        console.warn('Could not load the sender profile for a new message:', userError);
      }
      setMessages((prev) => {
        if (prev.some((message) => message.id === payload.new.id)) return prev;
        return [...prev, {
          ...payload.new,
          user: userData || (payload.new.user_id === user?.id
            ? { name: user?.name || 'User', avatar: user?.avatar || '/pfp.jpg' }
            : { name: 'User', avatar: '/pfp.jpg' }),
          message_reactions: [],
        }];
      });
      const preview = isAiChatResponse(payload.new.content, payload.new.file_type)
        ? `ProjectFlow AI: ${getAiChatResponseText(payload.new.content)}`
        : payload.new.content || '';
      setLastMessagePreviews((current) => ({ ...current, [currentRoomId]: preview }));
      if (payload.new.user_id !== user?.id) {
        if (isAtLatestRef.current) {
          void markRoomRead();
        } else {
          setUnreadCounts((current) => ({
            ...current,
            [currentRoomId]: (current[currentRoomId] || 0) + 1,
          }));
        }
      }
    }
    if (payload.eventType === 'DELETE') {
      setMessages((prev) => prev.filter((msg) => msg.id !== payload.old.id));
    }
    if (payload.eventType === 'UPDATE') {
      setMessages((prev) =>
        prev.map((msg) => (msg.id === payload.new.id ? { ...msg, ...payload.new } : msg))
      );
    }
  };

  const markRoomRead = async () => {
    if (!user?.id) return;
    const { error } = await supabase
      .from('workspace_channel_reads')
      .upsert(
        { channel_id: currentRoomId, user_id: user.id, last_read_at: new Date().toISOString() },
        { onConflict: 'channel_id,user_id' }
      );
    if (error) {
      console.warn('Could not save chat read state. Apply the collaboration migration to enable unread counts.', error);
      return;
    }
    setUnreadCounts((current) => ({ ...current, [currentRoomId]: 0 }));
  };

  const saveRoomPreference = async (
    updates: { wallpaper?: ChatWallpaper; wallpaper_url?: string | null; is_muted?: boolean }
  ): Promise<boolean> => {
    if (!user?.id) return false;
    const wallpaperUrl =
      updates.wallpaper_url !== undefined
        ? updates.wallpaper_url
        : activeWallpaper === 'custom' && isValidChatWallpaperUrl(activeWallpaperUrl)
        ? activeWallpaperUrl.trim()
        : null;
    if (wallpaperUrl && !isValidChatWallpaperUrl(wallpaperUrl)) {
      toast.error('Enter a valid HTTP or HTTPS wallpaper URL before applying it.');
      return false;
    }
    const { error } = await supabase.from('workspace_channel_preferences').upsert(
      {
        channel_id: currentRoomId,
        user_id: user.id,
        wallpaper: updates.wallpaper ?? activeWallpaper,
        wallpaper_url: wallpaperUrl,
        is_muted: updates.is_muted ?? isCurrentRoomMuted,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'channel_id,user_id' }
    );
    let saved = true;
    if (error) {
      const errorMessage = [error.message, error.details, error.hint].filter(Boolean).join(' ');
      console.error('Could not save chat preference:', {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });
      toast.error(`Could not save chat preference: ${errorMessage}`);
      saved = false;
    }
    if (updates.is_muted !== undefined) {
      setMutedRooms((current) => ({ ...current, [currentRoomId]: updates.is_muted || false }));
    }
    return saved;
  };

  const fetchMessages = async (reset = true, search = '') => {
    const requestId = ++fetchRequestIdRef.current;
    let query = supabase
      .from('messages')
      .select('*, message_reactions(*)')
      .eq('room_id', currentRoomId);

    const normalizedSearch = search.trim();
    if (normalizedSearch) query = query.ilike('content', `%${normalizedSearch}%`);
    if (!reset && oldestMessageAtRef.current) {
      query = query.lt('created_at', oldestMessageAtRef.current);
    }

    const { data, error } = await query
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      console.error('Error fetching chat messages:', error);
      toast.error('Could not load messages');
      return;
    }

    const rawPage = (data || []).reverse() as Message[];
    const senderIds = [...new Set(rawPage.map((message) => message.user_id))];
    const { data: profileData, error: profilesError } = senderIds.length
      ? await supabase
        .from('user_profiles')
        .select('id, name, avatar')
        .in('id', senderIds)
      : { data: [], error: null };
    if (profilesError) {
      console.warn('Could not load chat sender profiles:', profilesError);
    }

    const profilesById = new Map(
      (profileData || []).map((profile: { id: string; name: string | null; avatar: string | null }) => [
        profile.id,
        { name: profile.name || 'User', avatar: profile.avatar || '/pfp.jpg' },
      ])
    );
    const page = rawPage.map((message) => ({
      ...message,
      user: profilesById.get(message.user_id) || (message.user_id === user?.id
        ? { name: user?.name || 'User', avatar: user?.avatar || '/pfp.jpg' }
        : { name: 'User', avatar: '/pfp.jpg' }),
    }));
    if (requestId !== fetchRequestIdRef.current) return;
    if (reset) {
      oldestMessageAtRef.current = page[0]?.created_at || null;
      setHasOlderMessages(page.length === 50);
      setMessages(page);
    } else {
      const oldestMessageAt = page[0]?.created_at;
      if (oldestMessageAt) oldestMessageAtRef.current = oldestMessageAt;
      setHasOlderMessages(page.length === 50);
      setMessages((current) => {
        const existingIds = new Set(current.map((message) => message.id));
        return [...page.filter((message) => !existingIds.has(message.id)), ...current];
      });
    }
  };

  const loadOlderMessages = async () => {
    if (!hasOlderMessages || loadingOlderMessages) return;
    const list = messagesListRef.current;
    const previousHeight = list?.scrollHeight || 0;
    const previousTop = list?.scrollTop || 0;
    setLoadingOlderMessages(true);
    try {
      await fetchMessages(false, messageSearchQuery);
      requestAnimationFrame(() => {
        if (list) list.scrollTop = previousTop + list.scrollHeight - previousHeight;
      });
    } finally {
      setLoadingOlderMessages(false);
    }
  };

  const submitMessageText = async (text: string) => {
    if (!text.trim() || !user) return;
    const messageBody = text.trim();
    const content = isDecisionDraft ? `[Decision] ${messageBody}` : messageBody;
    const assistantPrompt = getTeamChatAssistantMentionPrompt(messageBody);
    setNewMessage('');
    setShowInputEmojiPicker(false);
    triggerHaptic('tap');

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    isAtLatestRef.current = true;
    const { error } = await supabase.from('messages').insert({
      room_id: currentRoomId,
      user_id: user.id,
      content: content,
    });

    if (error) {
      toast.error('Failed to send message');
      setNewMessage(messageBody);
    } else {
      isAtLatestRef.current = true;
      setNewMessageCount(0);
      setIsDecisionDraft(false);
      if (assistantPrompt) {
        setAssistantMentionPrompt(assistantPrompt);
        setAssistantMentionRoom(currentRoomId);
        setIsAssistantOpen(true);
      }
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitMessageText(newMessage);
  };

  const postAssistantReply = async (reply: string, roomId: string, apiKey: string) => {
    if (!user || roomId !== currentRoomId) {
      throw new Error('The active chat changed before the assistant reply could be posted.');
    }
    const { error } = await supabase.from('messages').insert({
      room_id: roomId,
      user_id: user.id,
      content: `AI response: ${reply}`,
      file_type: 'ai',
    });
    if (error) throw error;
    assistantHandoffKeyRef.current = {
      userId: user.id,
      apiKey,
      expiresAt: Date.now() + 10 * 60 * 1000,
    };
    setAssistantMentionPrompt(null);
    setAssistantMentionRoom(null);
  };

  const handleFileUpload = async (url: string, type: string) => {
    if (!user) return;
    triggerHaptic('tap');
    const { error } = await supabase.from('messages').insert({
      room_id: currentRoomId,
      user_id: user.id,
      content: type === 'image' ? 'Shared an image' : 'Shared an attachment',
      file_url: url,
      file_type: type,
    });

    if (error) {
      toast.error('Failed to share file');
    } else {
      toast.success('File shared in chat');
    }
  };

  const handleSendVoiceNote = async (audioUrl: string, durationSec: number) => {
    if (!user) return;
    triggerHaptic('tap');
    const { error } = await supabase.from('messages').insert({
      room_id: currentRoomId,
      user_id: user.id,
      content: `Voice note • ${durationSec}s`,
      file_url: audioUrl,
      file_type: 'audio',
    });

    if (error) {
      toast.error('Failed to send voice note');
    } else {
      toast.success('Voice note sent');
    }
  };

  const handleEdit = async (id: string, newContent: string) => {
    await supabase.from('messages').update({ content: newContent, is_edited: true }).eq('id', id);
  };

  const handleDelete = async (id: string) => {
    triggerHaptic('warning');
    await supabase.from('messages').delete().eq('id', id);
    toast.success('Message deleted');
  };

  const handleReaction = async (messageId: string, emoji: string) => {
    if (!user) return;
    triggerHaptic('tap');

    const { data: existing } = await supabase
      .from('message_reactions')
      .select('id')
      .eq('message_id', messageId)
      .eq('user_id', user.id)
      .eq('emoji', emoji)
      .single();

    if (existing) {
      await supabase.from('message_reactions').delete().eq('id', existing.id);
    } else {
      await supabase.from('message_reactions').insert({
        message_id: messageId,
        user_id: user.id,
        emoji: emoji,
      });
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;
    const formattedName = newChannelName
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '');
    if (!formattedName) return;

    setIsChannelLoading(true);
    const newChannel: Channel = {
      id: `room_${formattedName}`,
      name: formattedName,
      description: newChannelDesc.trim() || 'Custom discussion channel',
      is_private: newChannelIsPrivate,
      created_by: user.id,
    };

    try {
      const { data: createdChannel, error: createError } = await supabase
        .from('workspace_channels')
        .insert({
          id: newChannel.id,
          name: newChannel.name,
          description: newChannel.description,
          is_private: newChannelIsPrivate,
          created_by: user.id,
        })
        .select('id, name, description, is_private, created_by')
        .single();

      if (createError) {
        const migrationMissing = ['42P01', 'PGRST202', 'PGRST205'].includes(createError.code || '');
        if (!migrationMissing || newChannelIsPrivate) throw createError;

        const localChannels = [...channels, newChannel];
        setChannels(localChannels);
        localStorage.setItem('projectflow_channels', JSON.stringify(localChannels));
        toast.warning(`Channel #${formattedName} is local to this browser. Apply the collaboration migration to share it.`);
      } else {
        const members = [...new Set([user.id, ...inviteeIds])].map((userId) => ({
          channel_id: newChannel.id,
          user_id: userId,
        }));
        const { error: membersError } = await supabase
          .from('workspace_channel_members')
          .insert(members);
        if (membersError) {
          await supabase.from('workspace_channels').delete().eq('id', newChannel.id);
          throw membersError;
        }
        setChannels((current) => [...current, createdChannel as Channel]);
        toast.success(`Shared channel #${formattedName} created`);
      }

      setIsAddChannelOpen(false);
      setNewChannelName('');
      setNewChannelDesc('');
      setInviteeIds([]);
      setNewChannelIsPrivate(false);
      triggerHaptic('success');
      navigate(`/messages/${newChannel.id}`);
    } catch (error) {
      console.error('Could not create chat channel:', error);
      toast.error(newChannelIsPrivate
        ? 'Could not create the private channel. Apply the collaboration migration and check your access.'
        : 'Could not create this channel. The name may already be in use.');
    } finally {
      setIsChannelLoading(false);
    }
  };

  const isDM = currentRoomId.startsWith('dm_');
  let dmRecipient: TeamUser | undefined;
  if (isDM && user) {
    const parts = currentRoomId.replace('dm_', '').split('_');
    const recipientId = parts.find((id) => id !== user.id) || parts[0];
    dmRecipient = users.find((u) => u.id === recipientId);
  }

  const currentChannel = channels.find((c) => c.id === currentRoomId);

  const getDMRoomId = (otherUserId: string) => {
    if (!user) return 'room_1';
    const ids = [user.id, otherUserId].sort();
    return `dm_${ids[0]}_${ids[1]}`;
  };

  const filteredChannels = channels.filter((c) =>
    c.name.toLowerCase().includes(searchQuery.toLowerCase())
  );
  const filteredUsers = users.filter(
    (u) =>
      u.id !== user?.id &&
      (u.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        u.role?.toLowerCase().includes(searchQuery.toLowerCase()))
  );
  const visibleMessages = messages.filter((message) => {
    const isDecision = message.content.trimStart().startsWith('[Decision]');
    if (messageView === 'files' && (!message.file_url || message.file_type === 'audio')) return false;
    if (messageView === 'decisions' && !isDecision) return false;
    const query = messageSearchQuery.trim().toLowerCase();
    if (!query) return true;
    return (
      message.content.toLowerCase().includes(query) ||
      message.user?.name?.toLowerCase().includes(query)
    );
  });
  const sharedFileCount = messages.filter((message) => Boolean(message.file_url) && message.file_type !== 'audio').length;
  const decisionCount = messages.filter((message) => message.content.trimStart().startsWith('[Decision]')).length;
  const accentColors: Record<typeof accentColor, string> = {
    indigo: '#4f46e5',
    emerald: '#059669',
    blue: '#2563eb',
    purple: '#9333ea',
    rose: '#e11d48',
    orange: '#ea580c',
  };

  return (
    <div className={`messages-page relative flex h-full min-h-0 overflow-hidden ${isSkyLight ? 'sky-light-messages aqua-glass-page' : isAquaDark ? 'aqua-dark-messages' : 'bg-white dark:bg-gray-900'}`}>
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 lg:hidden backdrop-blur-sm"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      <aside
        id="conversation-navigation"
        data-aqua-surface
        className={`team-chat-conversations fixed lg:static inset-y-0 left-0 z-40 ${
          isSidebarCompact ? 'w-72 md:w-80 lg:w-20' : 'w-72 md:w-80'
        } ${isSidebarHidden ? 'lg:hidden' : ''} bg-gray-50 dark:bg-gray-900 border-r border-gray-200 dark:border-gray-800 flex flex-col transition-all duration-200 ease-in-out ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className={`p-4 border-b border-gray-200 dark:border-gray-800 flex items-center justify-between ${
          isSidebarCompact ? 'lg:flex-col lg:justify-center lg:gap-2 lg:p-2' : ''
        }`}>
          <div className={`flex items-center gap-2.5 ${isSidebarCompact ? 'lg:justify-center' : ''}`}>
            <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-sm shadow-sm">
              <MessageSquare size={16} />
            </div>
            <div className={isSidebarCompact ? 'lg:hidden' : ''}>
              <h2 className="font-bold text-sm text-gray-900 dark:text-white">Conversations</h2>
              <p className="text-[11px] text-gray-500">
                {channels.length} channels • {users.length} members
              </p>
            </div>
          </div>

          <div className={`flex items-center gap-1 ${isSidebarCompact ? 'lg:flex-col' : ''}`}>
            <button
              type="button"
              onClick={() => setIsSidebarCompact((compact) => !compact)}
              aria-label={isSidebarCompact ? 'Expand conversations sidebar' : 'Compact conversations sidebar'}
              aria-pressed={isSidebarCompact}
              title={isSidebarCompact ? 'Expand sidebar' : 'Compact sidebar'}
              className={`hidden lg:flex rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-200/60 hover:text-indigo-600 dark:hover:bg-gray-800 ${
                isSidebarCompact ? 'lg:h-8 lg:w-8 lg:items-center lg:justify-center lg:rounded-xl lg:p-0' : ''
              }`}
            >
              {isSidebarCompact ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
            <button
              type="button"
              onClick={() => setIsSidebarHidden(true)}
              aria-label="Hide conversations sidebar"
              title="Hide sidebar"
              className={`hidden lg:flex rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-200/60 hover:text-indigo-600 dark:hover:bg-gray-800 ${
                isSidebarCompact ? 'lg:h-8 lg:w-8 lg:items-center lg:justify-center lg:rounded-xl lg:p-0' : ''
              }`}
            >
              <X size={16} />
            </button>
            <button
              onClick={() => setIsSidebarOpen(false)}
              aria-label="Close conversations sidebar"
              className="lg:hidden p-1 text-gray-400 hover:text-gray-600"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className={`p-3 ${isSidebarCompact ? 'lg:p-2' : ''}`}>
          <div className={`relative ${isSidebarCompact ? 'lg:hidden' : ''}`}>
            <Search size={14} className="absolute left-3 top-2.5 text-gray-400" />
            <input
              ref={sidebarSearchRef}
              type="text"
              placeholder="Search chat or people..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              data-aqua-surface
              className="w-full pl-8 pr-3 py-1.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-xs text-gray-900 dark:text-white placeholder-gray-400 outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
          {isSidebarCompact && (
            <button
              type="button"
              onClick={() => {
                setIsSidebarCompact(false);
                window.requestAnimationFrame(() => sidebarSearchRef.current?.focus());
              }}
              aria-label="Search conversations and people"
              title="Search conversations and people"
              className="hidden lg:flex mx-auto h-9 w-9 items-center justify-center rounded-xl text-gray-500 transition-colors hover:bg-gray-200/60 hover:text-indigo-600 dark:hover:bg-gray-800"
            >
              <Search size={16} />
            </button>
          )}
        </div>

        <div className={`relative mx-3 mb-3 ${isSidebarCompact ? 'lg:mx-auto lg:w-10' : ''}`}>
          <div className={`grid grid-cols-2 gap-2 ${isSidebarCompact ? 'lg:grid-cols-1' : ''}`}>
            {user?.id && (
              <button
                type="button"
                ref={assistantButtonRef}
                onClick={() => setIsAssistantOpen(true)}
                aria-label="Open team chat assistant"
                aria-controls="team-chat-assistant-panel"
                aria-expanded={isAssistantOpen}
                title="Team chat assistant"
                className={`inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-indigo-900/70 dark:bg-indigo-950/40 dark:text-indigo-300 dark:hover:bg-indigo-950 ${
                  isSidebarCompact ? 'lg:h-10 lg:min-h-10 lg:w-10 lg:rounded-xl lg:px-0' : ''
                }`}
              >
                <Sparkles size={15} aria-hidden="true" />
                <span className={isSidebarCompact ? 'lg:hidden' : ''}>Assistant</span>
              </button>
            )}
            <div
              className={`relative min-w-0 ${!user?.id ? 'col-span-2' : ''} ${
                isSidebarCompact ? 'lg:col-span-1' : ''
              }`}
              ref={chatMenuRef}
            >
              <button
                type="button"
                ref={chatMenuButtonRef}
                onClick={() => {
                  const opening = !isChatMenuOpen;
                  setIsChatMenuOpen(opening);
                  setIsMessageSearchOpen(opening);
                }}
                aria-label={isChatMenuOpen ? 'Close chat menu' : 'Open chat menu'}
                aria-haspopup="dialog"
                aria-expanded={isChatMenuOpen}
                aria-controls={isChatMenuOpen ? 'chat-actions-menu' : undefined}
                title="Chat options"
                className={`inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-gray-200 px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-700 ${
                  isChatMenuOpen
                    ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'text-gray-500 hover:bg-gray-100 hover:text-indigo-600 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-indigo-400'
                } ${isSidebarCompact ? 'lg:h-10 lg:min-h-10 lg:w-10 lg:rounded-xl lg:px-0' : ''}`}
              >
                <Menu size={18} aria-hidden="true" />
                <span className={isSidebarCompact ? 'lg:hidden' : ''}>Options</span>
              </button>

              {isChatMenuOpen && (
                <div
                  id="chat-actions-menu"
                  role="dialog"
                  aria-label="Chat options"
                  className="absolute left-0 top-full z-50 mt-2 max-h-[80dvh] w-[min(22rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-gray-200 bg-white shadow-xl dark:border-gray-700 dark:bg-gray-900"
                >
                  <div className="border-b border-gray-200 p-3 dark:border-gray-700">
                    <label htmlFor="conversation-search" className="mb-2 block text-[10px] font-bold uppercase tracking-wider text-gray-400">
                      Search this conversation
                    </label>
                    <div className="relative">
                      <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
                      <input
                        id="conversation-search"
                        type="search"
                        value={messageSearchQuery}
                        onChange={(event) => setMessageSearchQuery(event.target.value)}
                        placeholder="Search messages..."
                        className="min-h-10 w-full rounded-xl border border-gray-200 bg-gray-50 pl-9 pr-3 text-sm text-gray-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
                      />
                    </div>
                    {messageSearchQuery && (
                      <p className="mt-1.5 text-[11px] text-gray-500 dark:text-gray-400" aria-live="polite">
                        {visibleMessages.length} {visibleMessages.length === 1 ? 'match' : 'matches'}
                      </p>
                    )}
                  </div>

                  <div className="border-b border-gray-200 p-2 dark:border-gray-700" role="group" aria-label="Conversation views">
                    <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-gray-400">Browse conversation</p>
                    {([
                      ['all', 'Messages', messages.length, MessageSquare],
                      ['files', 'Shared files', sharedFileCount, FileText],
                      ['decisions', 'Decisions', decisionCount, Target],
                    ] as const).map(([view, label, count, Icon]) => (
                      <button
                        key={view}
                        type="button"
                        aria-pressed={messageView === view}
                        onClick={() => {
                          setMessageView(view);
                          setIsChatMenuOpen(false);
                          setIsMessageSearchOpen(false);
                          chatMenuButtonRef.current?.focus();
                        }}
                        className={`flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                          messageView === view
                            ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                            : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'
                        }`}
                      >
                        <Icon size={15} aria-hidden="true" />
                        <span className="flex-1">{label}</span>
                        <span className="text-[10px] opacity-70">{count}</span>
                      </button>
                    ))}
                  </div>

                  <div className="border-b border-gray-200 p-2 dark:border-gray-700">
                    <button
                      type="button"
                      aria-pressed={isDecisionDraft}
                      onClick={() => setIsDecisionDraft((current) => !current)}
                      className={`flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                        isDecisionDraft
                          ? 'bg-violet-100 text-violet-800 dark:bg-violet-950/50 dark:text-violet-300'
                          : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'
                      }`}
                    >
                      <Target size={15} aria-hidden="true" />
                      <span className="flex-1">Mark next message as a decision</span>
                      <span className="text-[10px] opacity-70">{isDecisionDraft ? 'On' : 'Off'}</span>
                    </button>
                  </div>

                  <div className="p-2">
                    <button
                      type="button"
                      onClick={() => {
                        const nextMuted = !isCurrentRoomMuted;
                        setIsCurrentRoomMuted(nextMuted);
                        void saveRoomPreference({ is_muted: nextMuted });
                        toast.success(nextMuted ? 'Conversation muted' : 'Conversation unmuted');
                      }}
                      aria-label={isCurrentRoomMuted ? 'Unmute this conversation' : 'Mute this conversation'}
                      aria-pressed={isCurrentRoomMuted}
                      className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-xs font-semibold text-gray-600 transition-colors hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-gray-300 dark:hover:bg-gray-800"
                    >
                      {isCurrentRoomMuted ? <BellOff size={15} aria-hidden="true" /> : <Bell size={15} aria-hidden="true" />}
                      {isCurrentRoomMuted ? 'Unmute conversation' : 'Mute conversation'}
                    </button>
                  </div>
                </div>
              )}
            </div>
            {isDM && dmRecipient && (
              <Link
                to={`/profile/${dmRecipient.id}`}
                title="Open member profile"
                className={`col-span-2 inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-gray-200 px-2 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-700 dark:text-indigo-400 dark:hover:bg-indigo-950/30 ${
                  isSidebarCompact ? 'lg:col-span-1 lg:px-0' : ''
                }`}
              >
                <ExternalLink size={15} aria-hidden="true" />
                <span className={isSidebarCompact ? 'lg:hidden' : ''}>Profile</span>
              </Link>
            )}
          </div>
        </div>

        <div className={`flex-1 overflow-y-auto py-2 space-y-5 touch-scroll-smooth ${
          isSidebarCompact ? 'px-2 lg:px-1 lg:space-y-3' : 'px-3'
        }`}>
          <div>
            <div className={`flex items-center justify-between px-2 mb-1.5 ${
              isSidebarCompact ? 'lg:justify-center lg:gap-1 lg:px-0' : ''
            }`}>
              <button
                type="button"
                onClick={() => setIsChannelsCollapsed((collapsed) => !collapsed)}
                aria-label={`${isChannelsCollapsed ? 'Expand' : 'Collapse'} channels`}
                aria-expanded={!isChannelsCollapsed}
                aria-controls="conversation-channels-list"
                title={isChannelsCollapsed ? 'Expand channels' : 'Collapse channels'}
                className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg py-1 text-left text-[11px] font-bold uppercase tracking-wider text-gray-400 transition-colors hover:text-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:hover:text-gray-200 ${
                  isSidebarCompact ? 'lg:h-8 lg:w-8 lg:flex-none lg:justify-center lg:rounded-xl lg:p-0' : ''
                }`}
              >
                <Hash size={14} className="shrink-0" aria-hidden="true" />
                <span className={`flex min-w-0 flex-1 items-center gap-2 ${isSidebarCompact ? 'lg:hidden' : ''}`}>
                  Channels
                  <span className="rounded-full bg-gray-200/70 px-1.5 py-0.5 text-[9px] leading-none text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                    {channels.length}
                  </span>
                </span>
                <ChevronDown
                  size={14}
                  aria-hidden="true"
                  className={`shrink-0 transition-transform ${isChannelsCollapsed ? '-rotate-90' : ''} ${
                    isSidebarCompact ? 'lg:hidden' : ''
                  }`}
                />
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  setIsAddChannelOpen(true);
                }}
                className={`ml-1 rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-200/60 hover:text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:hover:bg-gray-800 dark:hover:text-indigo-400 ${
                  isSidebarCompact ? 'lg:h-8 lg:w-8 lg:p-0' : ''
                }`}
                aria-label="Create channel"
                title="Create Channel"
              >
                <Plus size={14} />
              </button>
            </div>

            <div
              id="conversation-channels-list"
              hidden={isChannelsCollapsed}
              className="space-y-0.5"
            >
              {filteredChannels.map((ch) => {
                const isActive = currentRoomId === ch.id;
                const unreadCount = unreadCounts[ch.id] || 0;
                return (
                  <button
                    key={ch.id}
                    onClick={() => {
                      triggerHaptic('tap');
                      navigate(`/messages/${ch.id}`);
                      setIsSidebarOpen(false);
                    }}
                    aria-label={`${ch.name}${ch.description ? `: ${ch.description}` : ''}${unreadCount ? `, ${unreadCount} unread` : ''}`}
                    title={isSidebarCompact ? ch.name : undefined}
                    className={`team-chat-conversation-item relative w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors text-left ${
                      isActive
                        ? 'team-chat-conversation-item--active text-white font-semibold shadow-sm'
                        : 'text-gray-700 dark:text-gray-300 hover:bg-gray-200/50 dark:hover:bg-gray-800/60'
                    } ${isSidebarCompact ? 'lg:mx-auto lg:h-10 lg:w-10 lg:justify-center lg:rounded-xl lg:px-0 lg:py-0' : ''}`}
                  >
                    {ch.is_private
                      ? <Lock size={14} className={isActive ? 'text-white' : 'text-gray-400'} />
                      : <Hash size={15} className={isActive ? 'text-white' : 'text-gray-400'} />}
                    <span className={`min-w-0 flex-1 ${isSidebarCompact ? 'lg:hidden' : ''}`}>
                      <span className={`block truncate ${unreadCount ? 'font-bold' : ''}`}>{ch.name}</span>
                      <span className={`block truncate text-[10px] ${isActive ? 'text-indigo-100' : 'text-gray-400'}`}>
                        {lastMessagePreviews[ch.id] || ch.description || 'No messages yet'}
                      </span>
                    </span>
                    {unreadCount > 0 && (
                      <span className={`min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] font-bold ${isActive ? 'bg-white/20 text-white' : 'bg-indigo-600 text-white'} ${isSidebarCompact ? 'lg:absolute lg:right-0 lg:top-0 lg:-translate-y-1/4 lg:translate-x-1/4' : ''}`}>
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setIsDirectMessagesCollapsed((collapsed) => !collapsed)}
              aria-label={`${isDirectMessagesCollapsed ? 'Expand' : 'Collapse'} direct messages`}
              aria-expanded={!isDirectMessagesCollapsed}
              aria-controls="direct-messages-list"
              title={isDirectMessagesCollapsed ? 'Expand direct messages' : 'Collapse direct messages'}
              className={`mb-1.5 flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[11px] font-bold uppercase tracking-wider text-gray-400 transition-colors hover:text-gray-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:hover:text-gray-200 ${
                isSidebarCompact ? 'lg:mx-auto lg:h-9 lg:w-10 lg:justify-center lg:rounded-xl lg:px-0 lg:py-0' : ''
              }`}
            >
              <Users size={14} className="shrink-0" aria-hidden="true" />
              <span className={`flex min-w-0 flex-1 items-center gap-2 ${isSidebarCompact ? 'lg:hidden' : ''}`}>
                Direct Messages
                <span className="rounded-full bg-gray-200/70 px-1.5 py-0.5 text-[9px] leading-none text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                  {filteredUsers.length}
                </span>
              </span>
              <ChevronDown
                size={14}
                aria-hidden="true"
                className={`shrink-0 transition-transform ${isDirectMessagesCollapsed ? '-rotate-90' : ''} ${
                  isSidebarCompact ? 'lg:hidden' : ''
                }`}
              />
            </button>

            <div
              id="direct-messages-list"
              hidden={isDirectMessagesCollapsed}
              className="space-y-0.5"
            >
              {filteredUsers.map((u) => {
                const dmId = getDMRoomId(u.id);
                const isActive = currentRoomId === dmId;
                const isOnline = onlineUserIds.has(u.id);
                const isRecipientDnd = isTeamUserDndActive(u);
                const unreadCount = unreadCounts[dmId] || 0;

                return (
                  <button
                    key={u.id}
                    onClick={() => {
                      triggerHaptic('tap');
                      navigate(`/messages/${dmId}`);
                      setIsSidebarOpen(false);
                    }}
                    aria-label={`${u.name}${u.role ? `, ${u.role}` : ''}${unreadCount ? `, ${unreadCount} unread` : ''}`}
                    title={isSidebarCompact ? u.name : undefined}
                    className={`team-chat-conversation-item relative w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs transition-colors text-left ${
                      isActive
                        ? 'team-chat-conversation-item--active text-white font-semibold shadow-sm'
                        : 'text-gray-700 dark:text-gray-300 hover:bg-gray-200/50 dark:hover:bg-gray-800/60'
                    } ${isSidebarCompact ? 'lg:mx-auto lg:h-10 lg:w-10 lg:justify-center lg:rounded-xl lg:px-0 lg:py-0' : ''}`}
                  >
                    <div className="relative shrink-0">
                      <img
                        src={
                          u.avatar ||
                          `https://ui-avatars.com/api/?name=${u.name}&background=6366f1&color=fff`
                        }
                        alt={u.name}
                        className="w-7 h-7 rounded-full object-cover border border-gray-200 dark:border-gray-700"
                      />
                      {isRecipientDnd ? (
                        <span
                          title="Do not disturb"
                          aria-label="Do not disturb"
                          className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border border-white bg-rose-500 dark:border-gray-800"
                        />
                      ) : (
                        isOnline && (
                          <span
                            className="absolute bottom-0 right-0 w-2 h-2 rounded-full border border-white dark:border-gray-800 bg-emerald-500"
                          />
                        )
                      )}
                    </div>

                    <div className={`flex-1 min-w-0 ${isSidebarCompact ? 'lg:hidden' : ''}`}>
                      <p className="truncate font-medium">{u.name}</p>
                      <p
                        className={`text-[10px] truncate ${
                          isActive ? 'text-indigo-200' : 'text-gray-400'
                        }`}
                      >
                        {lastMessagePreviews[dmId] || u.role || 'Member'}
                      </p>
                    </div>
                    {unreadCount > 0 && (
                      <span className={`min-w-5 rounded-full bg-indigo-600 px-1.5 py-0.5 text-center text-[10px] font-bold text-white ${isSidebarCompact ? 'lg:absolute lg:right-0 lg:top-0 lg:-translate-y-1/4 lg:translate-x-1/4' : ''}`}>
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}

              {filteredUsers.length === 0 && (
                <p className="text-[11px] text-gray-400 px-3 py-2">No members found.</p>
              )}
            </div>
          </div>
        </div>
      </aside>

      {isSidebarHidden && (
        <button
          type="button"
          onClick={() => setIsSidebarHidden(false)}
          aria-label="Show conversations sidebar"
          aria-controls="conversation-navigation"
          title="Show conversations sidebar"
          className="absolute left-3 top-3 z-20 hidden rounded-xl border border-gray-200 bg-white/80 p-2 text-gray-600 shadow-sm backdrop-blur-md transition-colors hover:bg-white dark:border-gray-700 dark:bg-gray-900/80 dark:text-gray-300 dark:hover:bg-gray-900 lg:flex"
        >
          <PanelLeftOpen size={17} aria-hidden="true" />
        </button>
      )}
      {!isSidebarOpen && (
        <button
          type="button"
          onClick={() => setIsSidebarOpen(true)}
          aria-label="Open conversations list"
          aria-controls="conversation-navigation"
          aria-expanded={isSidebarOpen}
          title="Open conversations list"
          className="absolute left-3 top-3 z-20 flex rounded-xl border border-gray-200 bg-white/80 p-2 text-gray-600 shadow-sm backdrop-blur-md transition-colors hover:bg-white dark:border-gray-700 dark:bg-gray-900/80 dark:text-gray-300 dark:hover:bg-gray-900 lg:hidden"
        >
          <MessageSquare size={17} aria-hidden="true" />
        </button>
      )}

      <div className="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden">
        <div className="team-chat-room-header relative z-20 flex min-h-16 items-center justify-between border-b border-border px-4 py-3 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-border bg-card/70 text-[color:var(--app-accent)] shadow-sm">
              {isDM ? <Users size={18} aria-hidden="true" /> : <Hash size={18} aria-hidden="true" />}
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold text-foreground">
                {isDM ? dmRecipient?.name || 'Direct message' : `#${currentChannel?.name || currentRoomId}`}
              </h1>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {isDM
                  ? dmRecipient?.role || 'Direct conversation'
                  : currentChannel?.description || 'Team conversation'}
              </p>
            </div>
          </div>
        </div>

        {messageView !== 'all' && (
          <div className="border-b border-gray-200 bg-white px-4 py-2 text-xs text-gray-500 dark:border-gray-800 dark:bg-gray-800 dark:text-gray-400">
            Showing {messageView === 'files' ? 'shared files' : 'recorded decisions'} in this conversation
          </div>
        )}

        <div
          ref={messagesListRef}
          onScroll={(event) => {
            const element = event.currentTarget;
            const atLatest = element.scrollHeight - element.scrollTop - element.clientHeight < 100;
            const wasAtLatest = isAtLatestRef.current;
            isAtLatestRef.current = atLatest;
            if (atLatest) {
              setNewMessageCount(0);
              if (!wasAtLatest) void markRoomRead();
            }
          }}
          className={`team-chat-messages-list relative min-h-0 flex-1 touch-scroll-smooth space-y-5 overflow-y-auto p-4 pb-36 transition-all duration-300 md:p-6 md:pb-40 ${activeWallpaperSurface.className}`}
          style={activeWallpaperSurface.style}
        >
          {hasOlderMessages && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={loadOlderMessages}
                disabled={loadingOlderMessages}
                className="rounded-full border border-gray-200 bg-white/80 px-4 py-2 text-xs font-semibold text-gray-600 shadow-sm backdrop-blur transition-colors hover:border-indigo-300 hover:text-indigo-600 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900/80 dark:text-gray-300 dark:hover:text-indigo-300"
              >
                {loadingOlderMessages ? 'Loading older messages…' : 'Load older messages'}
              </button>
            </div>
          )}
          {messages.length === 0 && (
            <div className="team-chat-empty-state h-full flex flex-col items-center justify-center text-center p-8 text-gray-400">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-900/20 text-indigo-500 flex items-center justify-center mb-3">
                <MessageSquare size={24} />
              </div>
              <h3 className="font-bold text-sm text-gray-700 dark:text-gray-300">
                {isDM
                  ? `This is the start of your direct conversation with ${dmRecipient?.name || 'them'}.`
                  : `Welcome to #${currentChannel?.name || currentRoomId}!`}
              </h3>
              <p className="text-xs text-gray-400 mt-1 max-w-sm">
                Send a message, voice note, or share a document to start collaborating in real time.
              </p>
            </div>
          )}

          {messages.length > 0 && visibleMessages.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-gray-500 dark:text-gray-400">
              {messageView === 'files' ? <FileText size={22} className="text-gray-400" /> : messageView === 'decisions' ? <Target size={22} className="text-gray-400" /> : <Search size={22} className="text-gray-400" />}
              <p>{messageView === 'files' ? 'No shared files in this conversation yet.' : messageView === 'decisions' ? 'No recorded decisions in this conversation yet.' : `No messages match “${messageSearchQuery}”.`}</p>
            </div>
          )}

          {visibleMessages.map((msg, index) => {
            const isAssistantMessage = isAiChatResponse(msg.content, msg.file_type);
            const isMe = msg.user_id === user?.id && !isAssistantMessage;
            const displayContent = isAssistantMessage ? getAiChatResponseText(msg.content) : msg.content;
            const prevMsg = messages[index - 1];
            const previousWasAssistant = prevMsg ? isAiChatResponse(prevMsg.content, prevMsg.file_type) : false;
            const showHeader = index === 0
              || previousWasAssistant !== isAssistantMessage
              || (!isAssistantMessage && prevMsg?.user_id !== msg.user_id);

            return (
              <div key={msg.id} className={`flex gap-3 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}>
                <div className="w-8 shrink-0 flex flex-col justify-end">
                  {showHeader && !isMe && (
                    isAssistantMessage ? (
                      <span className="flex h-8 w-8 items-center justify-center rounded-full border border-indigo-200 bg-indigo-50 text-indigo-600 shadow-sm dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300" aria-label="AI assistant">
                        <Bot size={17} aria-hidden="true" />
                      </span>
                    ) : (
                      <img
                        src={
                          msg.user?.avatar ||
                          `https://ui-avatars.com/api/?name=${msg.user?.name || 'User'}`
                        }
                        onError={(event) => {
                          event.currentTarget.src = '/pfp.jpg';
                        }}
                        className="w-8 h-8 rounded-full border border-gray-200 dark:border-gray-700 shadow-sm object-cover"
                        alt="avatar"
                      />
                    )
                  )}
                </div>

                <div className={`flex flex-col w-full ${isMe ? 'items-end' : 'items-start'}`}>
                  {showHeader && !isMe && (
                    <span className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 ml-1 mb-1">
                      {isAssistantMessage ? 'ProjectFlow AI' : msg.user?.name}
                    </span>
                  )}

                  <MessageBubble
                    message={{ ...msg, content: displayContent }}
                    isMe={isMe}
                    accentColor={accentColors[accentColor]}
                    onEdit={handleEdit}
                    onDelete={handleDelete}
                    onReact={handleReaction}
                  />

                  {isAssistantMessage && containsCodeSnippet(displayContent) && user?.id && (
                    <button
                      type="button"
                      onClick={() => {
                        const handoffKey = assistantHandoffKeyRef.current;
                        const apiKey = handoffKey?.userId === user.id && handoffKey.expiresAt > Date.now()
                          ? handoffKey.apiKey
                          : localStorage.getItem(getPersonalOpenRouterKeyStorageKey(user.id)) || '';
                        assistantHandoffKeyRef.current = null;
                        setTeamChatCodeHandoff({
                          userId: user.id,
                          prompt: getTeamChatCodeHandoffPrompt(displayContent),
                          apiKey,
                        });
                        navigate('/code?assistantHandoff=1');
                      }}
                      className="mt-1 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-3 text-xs font-semibold text-indigo-700 shadow-sm hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-indigo-800 dark:bg-gray-900 dark:text-indigo-300 dark:hover:bg-gray-800"
                    >
                      <Code2 size={14} aria-hidden="true" />
                      Open code in Code Studio
                    </button>
                  )}

                  <span className={`text-[10px] text-gray-400 mt-1 ${isMe ? 'mr-1' : 'ml-1'}`}>
                    {new Date(msg.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>
            );
          })}
          {newMessageCount > 0 && (
            <button
              type="button"
              onClick={() => {
                isAtLatestRef.current = true;
                setNewMessageCount(0);
                messagesEndRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
              }}
              className="sticky bottom-28 left-1/2 z-10 mx-auto flex min-h-10 -translate-x-1/2 items-center gap-2 rounded-full border border-indigo-200 bg-white/95 px-4 py-2 text-xs font-semibold text-indigo-700 shadow-lg backdrop-blur-md transition-colors hover:bg-indigo-50 md:bottom-32 dark:border-indigo-800 dark:bg-gray-900/95 dark:text-indigo-300 dark:hover:bg-gray-800"
            >
              {newMessageCount} new {newMessageCount === 1 ? 'message' : 'messages'} · Jump to latest
            </button>
          )}
          <SwipeToast
            open={newMessageCount > 0}
            onClose={() => setNewMessageCount(0)}
            onAction={() => {
              isAtLatestRef.current = true;
              setNewMessageCount(0);
              messagesEndRef.current?.scrollIntoView({
                behavior: reduceMotion ? 'auto' : 'smooth',
              });
            }}
            title={`${newMessageCount} new ${newMessageCount === 1 ? 'message' : 'messages'}`}
            description="Jump to the latest conversation."
            actionLabel="Jump"
            background="var(--card)"
            color="var(--foreground)"
            fuseColor="var(--app-accent)"
            duration={8000}
            pauseOnHover
            closeButton
          />
          <div ref={messagesEndRef} />
        </div>

        <div className="team-chat-composer-dock pointer-events-none absolute inset-x-0 bottom-0 z-20 p-3 md:p-4">
          <div className="pointer-events-none mb-1 h-5">
            <TypingIndicator users={typingUsers} />
          </div>
          {showInputEmojiPicker && (
            <div
              ref={emojiPickerRef}
              className="pointer-events-auto absolute bottom-20 left-4 z-50 overflow-hidden rounded-2xl shadow-2xl animate-in zoom-in-95 duration-150 md:left-12"
            >
              <EmojiPicker
                theme={theme === 'dark' ? Theme.DARK : Theme.LIGHT}
                onEmojiClick={(emojiData: EmojiClickData) => {
                  setNewMessage((prev) => prev + emojiData.emoji);
                }}
                width={320}
                height={380}
                lazyLoadEmojis={true}
                searchPlaceHolder="Search emoji..."
              />
            </div>
          )}

          <form onSubmit={sendMessage} className="pointer-events-auto mx-auto flex max-w-5xl items-end gap-2">
            <div className="team-chat-composer-tools flex items-center gap-1 pb-1">
              <ChatFileButton onUploadComplete={handleFileUpload} />
              <ChatVoiceRecorder
                roomId={currentRoomId}
                onSendVoiceNote={handleSendVoiceNote}
              />
            </div>

            <div className="team-chat-composer lq-glass relative flex flex-1 items-center rounded-[26px] border border-border">
              <textarea
                ref={textareaRef}
                rows={1}
                value={newMessage}
                aria-label="Write a message"
                onChange={(e) => {
                  setNewMessage(e.target.value);
                  e.target.style.height = 'auto';
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
                }}
                onFocus={() => {
                  if (isAtLatestRef.current) {
                    setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' }), 120);
                  }
                }}
                onKeyDown={(e) => {
                  broadcastTyping();
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage(e);
                  }
                }}
                placeholder={
                  isDM
                    ? `Message ${dmRecipient?.name || 'user'}...`
                    : `Message #${currentChannel?.name || currentRoomId}... (use @AI for a reply)`
                }
                className="w-full pl-4 pr-16 py-3 bg-transparent border-0 outline-none text-xs sm:text-sm text-gray-900 dark:text-white transition-all placeholder-gray-400 resize-none max-h-32 custom-scrollbar"
              />

              <div className="team-chat-composer-actions absolute bottom-2 right-2 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    setIsThemeModalOpen(true);
                  }}
                  className="p-1.5 text-gray-400 hover:text-indigo-500 hover:bg-gray-200/50 dark:hover:bg-gray-800 rounded-lg transition-colors cursor-pointer"
                  title="Customize chat wallpaper and theme"
                >
                  <Palette size={17} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    setShowInputEmojiPicker(!showInputEmojiPicker);
                  }}
                  className="p-1.5 text-gray-400 hover:text-amber-500 hover:bg-gray-200/50 dark:hover:bg-gray-800 rounded-lg transition-colors"
                  title="Insert emoji"
                >
                  <Smile size={17} />
                </button>
              </div>
            </div>

            <FoldSend
              onSend={() => submitMessageText(newMessage)}
              label="Send"
              pendingLabel="Sending"
              successLabel="Sent"
              retryLabel="Retry"
              color="var(--foreground)"
              background="var(--app-accent)"
              successColor="#10b981"
              errorColor="#ef4444"
              width={44}
              height={44}
              radius={16}
              disabled={!newMessage.trim()}
              className="team-chat-send-button shrink-0"
            />
          </form>
        </div>
      </div>

      {isAddChannelOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-gray-800 w-full max-w-md rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 dark:border-gray-700 flex justify-between items-center bg-gray-50 dark:bg-gray-900/50">
              <h3 className="font-bold text-base text-gray-900 dark:text-white">Create New Channel</h3>
              <button
                onClick={() => setIsAddChannelOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateChannel} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 uppercase mb-1">
                  Channel Name *
                </label>
                <div className="relative flex items-center">
                  <span className="absolute left-3 text-gray-400 font-bold">#</span>
                  <input
                    required
                    autoFocus
                    type="text"
                    placeholder="announcements"
                    value={newChannelName}
                    onChange={(e) => setNewChannelName(e.target.value)}
                    className="w-full pl-8 pr-4 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 uppercase mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  placeholder="What is this channel about?"
                  value={newChannelDesc}
                  onChange={(e) => setNewChannelDesc(e.target.value)}
                  className="w-full px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 text-sm resize-none"
                />
              </div>

              <label className="flex items-start gap-2 rounded-xl border border-gray-200 p-3 text-xs dark:border-gray-700">
                <input
                  type="checkbox"
                  checked={newChannelIsPrivate}
                  onChange={(event) => {
                    setNewChannelIsPrivate(event.target.checked);
                    if (!event.target.checked) setInviteeIds([]);
                  }}
                  className="mt-0.5 accent-indigo-600"
                />
                <span>
                  <span className="block font-semibold text-gray-800 dark:text-gray-200">Private channel</span>
                  <span className="mt-0.5 block text-gray-500 dark:text-gray-400">
                    Only you and invited members can discover or read this channel.
                  </span>
                </span>
              </label>

              {newChannelIsPrivate && (
                <fieldset className="space-y-2">
                  <legend className="text-xs font-bold text-gray-700 dark:text-gray-300">Invite members</legend>
                  <div className="max-h-32 space-y-1 overflow-y-auto rounded-xl border border-gray-200 p-2 dark:border-gray-700">
                    {users.filter((member) => member.id !== user?.id).map((member) => (
                      <label key={member.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-900">
                        <input
                          type="checkbox"
                          checked={inviteeIds.includes(member.id)}
                          onChange={(event) => setInviteeIds((current) =>
                            event.target.checked
                              ? [...current, member.id]
                              : current.filter((id) => id !== member.id)
                          )}
                          className="accent-indigo-600"
                        />
                        <span className="truncate">{member.name || member.email}</span>
                      </label>
                    ))}
                    {users.filter((member) => member.id !== user?.id).length === 0 && (
                      <p className="px-2 py-1 text-xs text-gray-400">No other workspace members found.</p>
                    )}
                  </div>
                </fieldset>
              )}

              <div className="pt-3 flex justify-end gap-2 border-t border-gray-100 dark:border-gray-700">
                <button
                  type="button"
                  onClick={() => setIsAddChannelOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!newChannelName.trim() || isChannelLoading}
                  className="px-4 py-2 text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-md disabled:opacity-50"
                >
                  {isChannelLoading ? 'Creating…' : newChannelIsPrivate ? 'Create Private Channel' : 'Create Channel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <TeamChatAssistant
        key={currentRoomId}
        isOpen={isAssistantOpen && Boolean(user?.id)}
        onClose={closeAssistant}
        initialPrompt={assistantMentionPrompt}
        publicReplyRoom={assistantMentionRoom}
        onPublicReply={postAssistantReply}
        messages={messages.map((message) => ({
          content: message.content,
          user: message.user,
        }))}
      />

      {isThemeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-2xl animate-in zoom-in-95 duration-150 dark:border-gray-800 dark:bg-[#12161f]">
            <div className="flex shrink-0 items-center justify-between border-b border-gray-100 bg-gray-50 px-6 py-4 dark:border-gray-800 dark:bg-gray-900/50">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 rounded-xl">
                  <Palette size={18} />
                </div>
                <div>
                  <h3 className="font-bold text-base text-gray-900 dark:text-white">
                    Chat Themes & Wallpaper
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Wallpaper applies to this conversation; text color applies across your chats.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsThemeModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                ✕
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6">
              <div>
                <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  Chat Text Color Theme
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {CHAT_TEXT_THEME_OPTIONS.map((textOpt) => {
                    const isSelected = chatTextTheme === textOpt.id;
                    return (
                      <button
                        key={textOpt.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          triggerHaptic('tap');
                          setChatTextTheme(textOpt.id);
                          toast.success(`Chat text theme set to ${textOpt.name}`);
                        }}
                        className={`flex min-w-0 items-center gap-2.5 rounded-2xl border px-2.5 py-2 text-left transition-all ${
                          isSelected
                            ? 'border-indigo-500 bg-indigo-50/70 shadow-sm ring-2 ring-indigo-500/20 dark:border-indigo-400 dark:bg-indigo-950/40'
                            : 'border-gray-200 bg-white/80 hover:border-gray-300 hover:bg-white dark:border-gray-700 dark:bg-gray-800/80 dark:hover:bg-gray-800'
                        }`}
                      >
                        <span className={`flex h-9 w-10 shrink-0 items-center justify-center rounded-xl ${textOpt.bubbleMeClass}`}>
                          <span className={`text-[13px] font-black ${textOpt.textMeClass}`}>Aa</span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[11px] font-semibold text-gray-800 dark:text-gray-100">
                            {textOpt.name}
                          </span>
                          <span className={`block truncate text-[10px] ${textOpt.textThemClass}`}>
                            Sample message
                          </span>
                        </span>
                        {isSelected && (
                          <Check size={14} className="shrink-0 text-indigo-600 dark:text-indigo-400" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  Wallpapers &amp; Scenery
                </p>
                <div className="h-[270px] w-full overflow-hidden rounded-2xl border border-gray-200 bg-gray-100/70 dark:border-gray-800 dark:bg-gray-950/60 sm:h-[320px]">
                  <CircularGallery
                    items={CHAT_WALLPAPER_GALLERY_ITEMS}
                    activeIndex={activeWallpaperGalleryIndex >= 0 ? activeWallpaperGalleryIndex : undefined}
                    bend={3}
                    textColor={theme === 'dark' ? '#f8fafc' : '#1f2937'}
                    borderRadius={0.05}
                    font="bold 30px Arial"
                    scrollEase={0.05}
                    itemSize={0.82}
                    itemAspect={0.78}
                    gap={0.26}
                    wave={1}
                    fadeEdges={0.12}
                    shadow={0.25}
                    scrollSpeed={2}
                    autoScroll={0}
                    snap
                    grayscale={false}
                    showTitles
                    openOnClick={false}
                    intro={!reduceMotion}
                    aria-label="Chat wallpaper choices"
                    onItemClick={async (item) => {
                      const wallpaper = CHAT_WALLPAPER_OPTIONS.find(
                        (option) => option.id === item.id
                      );
                      if (!wallpaper) {
                        toast.error('The selected wallpaper is unavailable.');
                        return;
                      }
                      triggerHaptic('tap');
                      setActiveWallpaper(wallpaper.id);
                      if (await saveRoomPreference({ wallpaper: wallpaper.id, wallpaper_url: null })) {
                        toast.success(`Chat wallpaper set to ${wallpaper.name}`);
                      }
                    }}
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-gray-200 bg-gray-50/70 p-3.5 dark:border-gray-800 dark:bg-gray-900/50">
                <label
                  htmlFor="conversation-wallpaper-url"
                  className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400"
                >
                  Custom Scenery Image URL
                </label>
                <div className="flex gap-2">
                  <input
                    id="conversation-wallpaper-url"
                    type="url"
                    value={activeWallpaperUrl}
                    onChange={(e) => setActiveWallpaperUrl(e.target.value)}
                    placeholder="https://images.unsplash.com/photo-..."
                    aria-label="Custom scenery image URL"
                    aria-invalid={Boolean(activeWallpaperUrl) && !isValidChatWallpaperUrl(activeWallpaperUrl)}
                    className="flex-1 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs text-gray-900 outline-none focus:border-indigo-500 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={!isValidChatWallpaperUrl(customWallpaperUrl)}
                    onClick={async () => {
                      setActiveWallpaper('custom');
                      if (await saveRoomPreference({
                        wallpaper: 'custom',
                        wallpaper_url: activeWallpaperUrl.trim(),
                      })) {
                        toast.success('Applied custom scenery wallpaper');
                      }
                    }}
                    className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
                  >
                    Apply URL
                  </button>
                </div>
                {Boolean(activeWallpaperUrl) && !isValidChatWallpaperUrl(activeWallpaperUrl) && (
                  <p className="mt-1.5 text-[11px] text-red-600 dark:text-red-400">
                    Enter a valid HTTP or HTTPS image URL.
                  </p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center justify-between border-t border-gray-100 bg-gray-50 px-6 py-4 dark:border-gray-800 dark:bg-gray-900/40">
              <span className="text-xs text-gray-500 dark:text-gray-400">
                Current: <strong className="text-gray-900 dark:text-white">
                  {CHAT_WALLPAPER_OPTIONS.find((option) => option.id === activeWallpaper)?.name || 'Custom'}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  setIsThemeModalOpen(false);
                }}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-xs shadow-md transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}