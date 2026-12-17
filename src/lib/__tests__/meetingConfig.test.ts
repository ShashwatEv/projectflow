import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createMeetingInviteUrl,
  formatMeetingCode,
  getMeetingIceServers,
  getMeetingInviteOrigin,
  getMeetingRoomTopic,
  getMeetingSignalTopic,
  isMeetingSignal,
  normalizeMeetingCode,
} from '../meetingConfig';

const DEFAULT_STUN_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

describe('meeting configuration and signaling', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('uses the free public STUN fallback and accepts configured STUN/TURN servers', () => {
    expect(getMeetingIceServers('')).toEqual(DEFAULT_STUN_SERVERS);
    expect(getMeetingIceServers(undefined)).toEqual(DEFAULT_STUN_SERVERS);

    const customServers = JSON.stringify([
      { urls: 'stun:stun.l.google.com:19302' },
      {
        urls: 'turn:turn.example.com:3478',
        username: 'test-user',
        credential: 'test-password',
      },
    ]);

    expect(getMeetingIceServers(customServers)).toEqual([
      { urls: 'stun:stun.l.google.com:19302' },
      {
        urls: 'turn:turn.example.com:3478',
        username: 'test-user',
        credential: 'test-password',
      },
    ]);
  });

  it('throws a clear error when VITE_MEETING_ICE_SERVERS is invalid', () => {
    expect(() => getMeetingIceServers('not-json')).toThrow(
      'VITE_MEETING_ICE_SERVERS must contain a JSON array of ICE servers.'
    );
    expect(() => getMeetingIceServers('[]')).toThrow(
      'VITE_MEETING_ICE_SERVERS must be a non-empty JSON array.'
    );
    expect(() => getMeetingIceServers('[{"urls":""}]')).toThrow(
      'ICE server 1 needs a string URL or non-empty URL array.'
    );
  });

  it('formats room topics, signal topics, meeting codes, and invite URLs', () => {
    expect(getMeetingRoomTopic('meeting-123')).toBe('projectflow-meeting:meeting-123');
    expect(getMeetingSignalTopic('m1', 'userA', 'userB')).toBe(
      'projectflow-meeting-signal:m1:userA:userB'
    );
    expect(normalizeMeetingCode(' 6d02-4b79 7e52 ')).toBe('6D024B797E52');
    expect(formatMeetingCode('6d024b797e524888')).toBe('6D02-4B79-7E52-4888');
    expect(createMeetingInviteUrl('6d024b797e524888', 'https://projectflow-d9dk.onrender.com')).toBe(
      'https://projectflow-d9dk.onrender.com/meetings?code=6D02-4B79-7E52-4888'
    );
  });

  it('resolves invite origins across desktop, configured override, and browser contexts', () => {
    expect(getMeetingInviteOrigin('https://custom.example.com/', true, 'http://localhost:5173')).toBe(
      'https://custom.example.com/'
    );
    expect(getMeetingInviteOrigin('', true, 'http://localhost:5173')).toBe(
      'https://projectflow-d9dk.onrender.com'
    );
    expect(getMeetingInviteOrigin('', false, 'http://localhost:5173')).toBe(
      'http://localhost:5173'
    );
  });

  it('validates WebRTC offer, answer, and ICE candidate signals', () => {
    expect(
      isMeetingSignal({
        type: 'offer',
        description: { type: 'offer', sdp: 'v=0\r\n...' },
      })
    ).toBe(true);

    expect(
      isMeetingSignal({
        type: 'answer',
        description: { type: 'answer', sdp: 'v=0\r\n...' },
      })
    ).toBe(true);

    expect(
      isMeetingSignal({
        type: 'ice',
        candidate: {
          candidate: 'candidate:1 1 UDP 2130706431 192.168.1.10 54321 typ host',
          sdpMid: '0',
          sdpMLineIndex: 0,
        },
      })
    ).toBe(true);

    expect(isMeetingSignal({ type: 'offer', description: { type: 'answer', sdp: 'v=0' } })).toBe(
      false
    );
    expect(isMeetingSignal({ type: 'ice', candidate: null })).toBe(false);
    expect(isMeetingSignal(null)).toBe(false);
  });
});