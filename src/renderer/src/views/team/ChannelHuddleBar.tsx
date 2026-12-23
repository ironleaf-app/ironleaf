// SPDX-License-Identifier: AGPL-3.0-or-later
// Encrypted Channel Huddle bar: real WebRTC mesh audio + optional getDisplayMedia screen sharing,
// live AudioContext speaking ring, Mute/Unmute, Share screen, expandable screen-share preview stage,
// and Auto-notes capture that writes a plain Markdown meeting note into Meetings/ on Leave.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TeamHuddlesWindowApi } from '../../../../main/ipc/team-channels';
import type { TeamsMemberView } from '../../../../main/teams/view';
import { memberTone, personInitials } from '../../../../shared/biz-team-helpers';
import type { TeamChannel } from '../../../../shared/team-channels';
import {
  buildHuddleNoteMarkdown,
  formatHuddleDuration,
  type ActiveHuddle,
  type HuddleLiveEvent,
  type HuddleParticipant,
  type HuddleSignalType,
} from '../../../../shared/team-huddles';
import { Icon } from '../../components/Icon';
import { isEnterKey } from '../../lib/enterKey';
import { openEntity } from '../../state/entityNav';
import { toast } from '../../state/store';
import '../../styles/phase6-huddles.css';

const RTC_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
const SPEAK_THRESHOLD = 0.032;
const SPEAK_HOLD_MS = 450;

/** Safely retrieves Wave 2 huddle & encrypted attachment bridge methods from `window.nv.teams` when wired. */
export function getHuddlesBridge(): Partial<TeamHuddlesWindowApi> {
  if (typeof window === 'undefined') return {};
  const nv = window.nv as unknown as Record<string, unknown> | undefined;
  const teams = nv?.teams as Partial<TeamHuddlesWindowApi> | undefined;
  const teamChannels = nv?.teamChannels as Partial<TeamHuddlesWindowApi> | undefined;
  return {
    listHuddles: teams?.listHuddles ?? teamChannels?.listHuddles,
    joinHuddle: teams?.joinHuddle ?? teamChannels?.joinHuddle,
    leaveHuddle: teams?.leaveHuddle ?? teamChannels?.leaveHuddle,
    updateHuddleState: teams?.updateHuddleState ?? teamChannels?.updateHuddleState,
    sendHuddleSignal: teams?.sendHuddleSignal ?? teamChannels?.sendHuddleSignal,
    saveHuddleRecap: teams?.saveHuddleRecap ?? teamChannels?.saveHuddleRecap,
    onHuddleEvent: teams?.onHuddleEvent ?? teamChannels?.onHuddleEvent,
    uploadAttachment: teams?.uploadAttachment ?? teamChannels?.uploadAttachment,
    downloadAttachment: teams?.downloadAttachment ?? teamChannels?.downloadAttachment,
    saveAttachment: teams?.saveAttachment ?? teamChannels?.saveAttachment,
  };
}

function RemoteAudioTrack({ stream }: { stream: MediaStream }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.srcObject = stream;
    void el.play().catch(() => undefined);
    return () => {
      el.srcObject = null;
    };
  }, [stream]);
  return <audio ref={audioRef} className="ch-sr-audio" autoPlay playsInline />;
}

function ScreenPreviewVideo({ stream, muted }: { stream: MediaStream; muted: boolean }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = stream;
    void el.play().catch(() => undefined);
    return () => {
      el.srcObject = null;
    };
  }, [stream]);
  return <video ref={videoRef} className="ch-screen-video" autoPlay playsInline muted={muted} />;
}

export interface ChannelHuddleBarProps {
  teamId?: string;
  activeChannel: TeamChannel | null;
  channels: readonly TeamChannel[];
  huddles: readonly ActiveHuddle[];
  members?: readonly TeamsMemberView[];
  meAccountId: string;
  meName: string;
  joinTrigger?: { channelId: string; nonce: number } | null;
  onJoinedChannelChange?: (channelId: string | null) => void;
  onLocalHuddleEvent?: (event: HuddleLiveEvent) => void;
}

export function ChannelHuddleBar({
  teamId,
  activeChannel,
  channels,
  huddles,
  members = [],
  meAccountId,
  meName,
  joinTrigger,
  onJoinedChannelChange,
  onLocalHuddleEvent,
}: ChannelHuddleBarProps) {
  const bridge = useMemo(() => getHuddlesBridge(), []);
  const effectiveTeamId = teamId || 'local';

  const [joinedChannelId, setJoinedChannelId] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [muted, setMuted] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [screenExpanded, setScreenExpanded] = useState(false);
  const [autoNotes, setAutoNotes] = useState(true);
  const [noteInput, setNoteInput] = useState('');
  const [noteBullets, setNoteBullets] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [speakingByAccount, setSpeakingByAccount] = useState<Record<string, boolean>>({});
  const [remoteAudioStreams, setRemoteAudioStreams] = useState<Record<string, MediaStream>>({});
  const [remoteScreen, setRemoteScreen] = useState<{ accountId: string; name: string; stream: MediaStream } | null>(null);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [savedRecap, setSavedRecap] = useState<{ path: string; channelName: string } | null>(null);

  const joinedChannelIdRef = useRef<string | null>(null);
  const startedAtMsRef = useRef<number>(0);
  const participantsSeenRef = useRef<Map<string, string>>(new Map());
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const makingOfferRef = useRef<Set<string>>(new Set());
  const localAudioRef = useRef<MediaStream | null>(null);
  const localScreenRef = useRef<MediaStream | null>(null);
  const screenSendersRef = useRef<Map<string, RTCRtpSender>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analysersRef = useRef<Map<string, { analyser: AnalyserNode; buf: Uint8Array<ArrayBuffer>; lastLoudAt: number }>>(new Map());
  const lastBroadcastSpeakRef = useRef<boolean>(false);
  const mutedRef = useRef<boolean>(false);
  const lastTriggerNonceRef = useRef<number>(0);

  useEffect(() => {
    joinedChannelIdRef.current = joinedChannelId;
    onJoinedChannelChange?.(joinedChannelId);
  }, [joinedChannelId, onJoinedChannelChange]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const activeChannelHuddle = useMemo(
    () => (activeChannel ? huddles.find((h) => h.channelId === activeChannel.id) ?? null : null),
    [huddles, activeChannel],
  );

  const joinedHuddle = useMemo(
    () => (joinedChannelId ? huddles.find((h) => h.channelId === joinedChannelId) ?? null : null),
    [huddles, joinedChannelId],
  );

  const joinedChannelMeta = useMemo(
    () => (joinedChannelId ? channels.find((c) => c.id === joinedChannelId) ?? null : null),
    [channels, joinedChannelId],
  );

  // Track every participant seen during the huddle for the Auto-notes summary.
  useEffect(() => {
    if (!joinedChannelId || !joinedHuddle) return;
    for (const p of joinedHuddle.participants) {
      if (p.accountId) participantsSeenRef.current.set(p.accountId, p.name || 'Teammate');
    }
  }, [joinedChannelId, joinedHuddle]);

  // Live call duration timer.
  useEffect(() => {
    if (!joinedChannelId) {
      setElapsedSeconds(0);
      return;
    }
    const tick = () => {
      if (startedAtMsRef.current > 0) {
        setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedAtMsRef.current) / 1000)));
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [joinedChannelId]);

  const attachAudioAnalyser = useCallback((accountId: string, stream: MediaStream) => {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx || stream.getAudioTracks().length === 0) return;
    try {
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.6;
      source.connect(analyser);
      analysersRef.current.set(accountId, {
        analyser,
        buf: new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount)),
        lastLoudAt: 0,
      });
    } catch {
      // Ignore AudioContext startup restrictions cleanly.
    }
  }, []);

  // Poll AudioContext analysers for smooth live speaking rings (local + remote peers).
  useEffect(() => {
    if (!joinedChannelId) {
      setSpeakingByAccount({});
      return;
    }
    const timer = window.setInterval(() => {
      const now = Date.now();
      const next: Record<string, boolean> = {};
      let changed = false;

      for (const [id, entry] of analysersRef.current.entries()) {
        if (id === meAccountId && mutedRef.current) {
          next[id] = false;
          continue;
        }
        entry.analyser.getByteTimeDomainData(entry.buf);
        let sumSq = 0;
        for (let i = 0; i < entry.buf.length; i++) {
          const centered = (entry.buf[i]! - 128) / 128;
          sumSq += centered * centered;
        }
        const rms = Math.sqrt(sumSq / entry.buf.length);
        if (rms >= SPEAK_THRESHOLD) {
          entry.lastLoudAt = now;
        }
        next[id] = now - entry.lastLoudAt < SPEAK_HOLD_MS;
      }

      setSpeakingByAccount((prev) => {
        const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
        for (const k of keys) {
          if (Boolean(prev[k]) !== Boolean(next[k])) {
            changed = true;
            break;
          }
        }
        return changed ? next : prev;
      });

      const localSpeaking = Boolean(next[meAccountId]);
      if (localSpeaking !== lastBroadcastSpeakRef.current && joinedChannelIdRef.current) {
        lastBroadcastSpeakRef.current = localSpeaking;
        void bridge
          .updateHuddleState?.({
            teamId: effectiveTeamId,
            channelId: joinedChannelIdRef.current,
            speaking: localSpeaking,
          })
          .catch(() => undefined);
      }
    }, 160);
    return () => window.clearInterval(timer);
  }, [joinedChannelId, meAccountId, bridge, effectiveTeamId]);

  const sendSignal = useCallback(
    (channelId: string, toUserId: string, signalType: HuddleSignalType, payload: unknown) => {
      void bridge
        .sendHuddleSignal?.({
          teamId: effectiveTeamId,
          channelId,
          toUserId,
          signalType,
          payload,
        })
        .catch(() => undefined);
    },
    [bridge, effectiveTeamId],
  );

  const closePeer = useCallback((peerId: string) => {
    const pc = peersRef.current.get(peerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      try {
        pc.close();
      } catch {
        // ignore close errors
      }
      peersRef.current.delete(peerId);
    }
    screenSendersRef.current.delete(peerId);
    pendingIceRef.current.delete(peerId);
    makingOfferRef.current.delete(peerId);
    analysersRef.current.delete(peerId);
    setRemoteAudioStreams((prev) => {
      if (!(peerId in prev)) return prev;
      const copy = { ...prev };
      delete copy[peerId];
      return copy;
    });
    setRemoteScreen((prev) => (prev?.accountId === peerId ? null : prev));
  }, []);

  const ensurePeerConnection = useCallback(
    (channelId: string, peerId: string, peerName?: string): RTCPeerConnection | null => {
      if (typeof RTCPeerConnection === 'undefined') return null;
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: RTC_SERVERS });
      peersRef.current.set(peerId, pc);

      if (localAudioRef.current) {
        for (const track of localAudioRef.current.getAudioTracks()) {
          pc.addTrack(track, localAudioRef.current);
        }
      }

      if (localScreenRef.current) {
        const videoTrack = localScreenRef.current.getVideoTracks()[0];
        if (videoTrack) {
          const sender = pc.addTrack(videoTrack, localScreenRef.current);
          screenSendersRef.current.set(peerId, sender);
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate && joinedChannelIdRef.current === channelId) {
          sendSignal(channelId, peerId, 'ice', ev.candidate.toJSON());
        }
      };

      pc.ontrack = (ev) => {
        const stream = ev.streams[0] ?? new MediaStream([ev.track]);
        if (ev.track.kind === 'audio') {
          setRemoteAudioStreams((prev) => ({ ...prev, [peerId]: stream }));
          attachAudioAnalyser(peerId, stream);
        } else if (ev.track.kind === 'video') {
          const resolvedName =
            peerName || participantsSeenRef.current.get(peerId) || 'Teammate';
          setRemoteScreen({ accountId: peerId, name: resolvedName, stream });
          ev.track.onended = () => {
            setRemoteScreen((prev) => (prev?.accountId === peerId ? null : prev));
          };
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          closePeer(peerId);
        }
      };

      return pc;
    },
    [attachAudioAnalyser, closePeer, sendSignal],
  );

  const sendOfferToPeer = useCallback(
    async (channelId: string, peerId: string, peerName?: string) => {
      const pc = ensurePeerConnection(channelId, peerId, peerName);
      if (!pc || makingOfferRef.current.has(peerId)) return;
      makingOfferRef.current.add(peerId);
      try {
        const offer = await pc.createOffer();
        if (pc.signalingState !== 'stable') return;
        await pc.setLocalDescription(offer);
        sendSignal(channelId, peerId, 'offer', pc.localDescription?.toJSON() ?? offer);
      } catch {
        // Ignore transient WebRTC negotiation races.
      } finally {
        makingOfferRef.current.delete(peerId);
      }
    },
    [ensurePeerConnection, sendSignal],
  );

  const stopScreenShareInternal = useCallback(
    async (broadcast: boolean) => {
      const stream = localScreenRef.current;
      localScreenRef.current = null;
      setLocalScreenStream(null);
      setScreenSharing(false);
      setScreenExpanded(false);

      if (stream) {
        for (const t of stream.getTracks()) t.stop();
      }

      const activeCh = joinedChannelIdRef.current;
      for (const [peerId, sender] of screenSendersRef.current.entries()) {
        const pc = peersRef.current.get(peerId);
        if (pc) {
          try {
            pc.removeTrack(sender);
            if (activeCh) void sendOfferToPeer(activeCh, peerId);
          } catch {
            // ignore track removal errors on closing peers
          }
        }
      }
      screenSendersRef.current.clear();

      if (broadcast && activeCh) {
        void bridge
          .updateHuddleState?.({
            teamId: effectiveTeamId,
            channelId: activeCh,
            screenSharing: false,
          })
          .catch(() => undefined);
        onLocalHuddleEvent?.({
          type: 'huddle.state',
          teamId: effectiveTeamId,
          channelId: activeCh,
          accountId: meAccountId,
          screenSharing: false,
        });
      }
    },
    [bridge, effectiveTeamId, meAccountId, onLocalHuddleEvent, sendOfferToPeer],
  );

  const cleanupMediaAndPeers = useCallback(() => {
    for (const peerId of [...peersRef.current.keys()]) {
      closePeer(peerId);
    }
    if (localAudioRef.current) {
      for (const t of localAudioRef.current.getTracks()) t.stop();
      localAudioRef.current = null;
    }
    if (localScreenRef.current) {
      for (const t of localScreenRef.current.getTracks()) t.stop();
      localScreenRef.current = null;
    }
    screenSendersRef.current.clear();
    analysersRef.current.clear();
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    setLocalScreenStream(null);
    setRemoteScreen(null);
    setRemoteAudioStreams({});
    setSpeakingByAccount({});
    setScreenSharing(false);
    setScreenExpanded(false);
  }, [closePeer]);

  // Cleanup cleanly if the user navigates away from Team Channels.
  useEffect(() => {
    return () => {
      const activeCh = joinedChannelIdRef.current;
      if (activeCh) {
        void bridge.leaveHuddle?.({ teamId: effectiveTeamId, channelId: activeCh }).catch(() => undefined);
      }
      cleanupMediaAndPeers();
    };
  }, [bridge, effectiveTeamId, cleanupMediaAndPeers]);

  // Listen to inbound WebRTC huddle signals & participant join/leave events.
  useEffect(() => {
    if (!bridge.onHuddleEvent) return;
    return bridge.onHuddleEvent((ev) => {
      const activeCh = joinedChannelIdRef.current;
      if (!activeCh || ev.channelId !== activeCh) return;
      if (ev.teamId !== effectiveTeamId && effectiveTeamId !== 'local') return;

      if (ev.type === 'huddle.left') {
        if (ev.accountId !== meAccountId) closePeer(ev.accountId);
        return;
      }

      if (ev.type === 'huddle.joined') {
        if (ev.participant.accountId !== meAccountId) {
          participantsSeenRef.current.set(ev.participant.accountId, ev.participant.name || 'Teammate');
          ensurePeerConnection(activeCh, ev.participant.accountId, ev.participant.name);
        }
        return;
      }

      if (ev.type !== 'huddle.signal' || ev.toUserId !== meAccountId || ev.fromUserId === meAccountId) return;

      const peerId = ev.fromUserId;
      const pc = ensurePeerConnection(activeCh, peerId, ev.fromName);
      if (!pc) return;

      if (ev.signalType === 'offer') {
        const desc = ev.payload as RTCSessionDescriptionInit;
        if (!desc || typeof desc.sdp !== 'string') return;
        void (async () => {
          try {
            const polite = meAccountId.localeCompare(peerId) < 0;
            const collision = makingOfferRef.current.has(peerId) || pc.signalingState !== 'stable';
            if (collision && !polite) return;
            if (collision) {
              await pc.setLocalDescription({ type: 'rollback' }).catch(() => undefined);
            }
            await pc.setRemoteDescription(new RTCSessionDescription(desc));
            const queued = pendingIceRef.current.get(peerId) ?? [];
            pendingIceRef.current.delete(peerId);
            for (const cand of queued) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => undefined);
            }
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendSignal(activeCh, peerId, 'answer', pc.localDescription?.toJSON() ?? answer);
          } catch {
            // Ignore malformed or stale remote offer.
          }
        })();
      } else if (ev.signalType === 'answer') {
        const desc = ev.payload as RTCSessionDescriptionInit;
        if (!desc || typeof desc.sdp !== 'string') return;
        void (async () => {
          try {
            if (pc.signalingState === 'have-local-offer') {
              await pc.setRemoteDescription(new RTCSessionDescription(desc));
              const queued = pendingIceRef.current.get(peerId) ?? [];
              pendingIceRef.current.delete(peerId);
              for (const cand of queued) {
                await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => undefined);
              }
            }
          } catch {
            // Ignore stale remote answer.
          }
        })();
      } else if (ev.signalType === 'ice') {
        const cand = ev.payload as RTCIceCandidateInit;
        if (!cand || typeof cand.candidate !== 'string') return;
        if (pc.remoteDescription) {
          void pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => undefined);
        } else {
          const list = pendingIceRef.current.get(peerId) ?? [];
          list.push(cand);
          pendingIceRef.current.set(peerId, list);
        }
      }
    });
  }, [bridge, effectiveTeamId, meAccountId, closePeer, ensurePeerConnection, sendSignal]);

  const handleJoin = useCallback(
    async (channelId: string) => {
      if (!channelId || joining) return;
      if (joinedChannelIdRef.current === channelId) return;

      // Leave previous channel huddle cleanly if switching channels.
      if (joinedChannelIdRef.current) {
        const prevCh = joinedChannelIdRef.current;
        cleanupMediaAndPeers();
        setJoinedChannelId(null);
        await bridge.leaveHuddle?.({ teamId: effectiveTeamId, channelId: prevCh }).catch(() => undefined);
      }

      setJoining(true);
      setNotice(null);
      setSavedRecap(null);
      setNoteBullets([]);
      setNoteInput('');
      participantsSeenRef.current = new Map([[meAccountId, meName]]);

      let startMuted = false;
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            video: false,
          });
          localAudioRef.current = stream;
          attachAudioAnalyser(meAccountId, stream);
        } catch {
          startMuted = true;
          setNotice('Microphone access is unavailable. You joined muted so you can still listen.');
        }
      } else {
        startMuted = true;
        setNotice('No microphone was detected on this device. You joined muted.');
      }

      setMuted(startMuted);
      startedAtMsRef.current = Date.now();
      setJoinedChannelId(channelId);

      try {
        let room: ActiveHuddle | null = null;
        if (bridge.joinHuddle) {
          room = await bridge.joinHuddle({
            teamId: effectiveTeamId,
            channelId,
            muted: startMuted,
            screenSharing: false,
          });
        }
        onLocalHuddleEvent?.({
          type: 'huddle.joined',
          teamId: effectiveTeamId,
          channelId,
          participant: {
            accountId: meAccountId,
            name: meName,
            muted: startMuted,
            screenSharing: false,
            joinedAt: String(startedAtMsRef.current),
          },
          startedAt: room?.startedAt || String(startedAtMsRef.current),
        });

        const peers = room?.participants.filter((p) => p.accountId !== meAccountId) ?? [];
        for (const peer of peers) {
          participantsSeenRef.current.set(peer.accountId, peer.name || 'Teammate');
          void sendOfferToPeer(channelId, peer.accountId, peer.name);
        }
      } catch {
        setNotice('Connected locally. Cloud huddle sync is offline right now.');
        onLocalHuddleEvent?.({
          type: 'huddle.joined',
          teamId: effectiveTeamId,
          channelId,
          participant: {
            accountId: meAccountId,
            name: meName,
            muted: startMuted,
            screenSharing: false,
            joinedAt: String(startedAtMsRef.current),
          },
        });
      } finally {
        setJoining(false);
      }
    },
    [
      joining,
      cleanupMediaAndPeers,
      bridge,
      effectiveTeamId,
      meAccountId,
      meName,
      attachAudioAnalyser,
      onLocalHuddleEvent,
      sendOfferToPeer,
    ],
  );

  // Trigger join when parent header button clicks "Start huddle" or "Join huddle".
  useEffect(() => {
    if (!joinTrigger || joinTrigger.nonce === lastTriggerNonceRef.current) return;
    lastTriggerNonceRef.current = joinTrigger.nonce;
    void handleJoin(joinTrigger.channelId);
  }, [joinTrigger, handleJoin]);

  const handleToggleMute = useCallback(async () => {
    const activeCh = joinedChannelIdRef.current;
    if (!activeCh) return;

    // If unmuting from listen-only mode without an active audio stream, request mic gracefully.
    if (muted && !localAudioRef.current && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        });
        localAudioRef.current = stream;
        attachAudioAnalyser(meAccountId, stream);
        for (const [peerId, pc] of peersRef.current.entries()) {
          for (const track of stream.getAudioTracks()) pc.addTrack(track, stream);
          void sendOfferToPeer(activeCh, peerId);
        }
        setNotice(null);
      } catch {
        setNotice('Microphone permission is blocked. Allow microphone access to unmute.');
        return;
      }
    }

    const nextMuted = !muted;
    setMuted(nextMuted);
    if (localAudioRef.current) {
      for (const track of localAudioRef.current.getAudioTracks()) {
        track.enabled = !nextMuted;
      }
    }
    void bridge
      .updateHuddleState?.({
        teamId: effectiveTeamId,
        channelId: activeCh,
        muted: nextMuted,
        ...(nextMuted ? { speaking: false } : {}),
      })
      .catch(() => undefined);
    onLocalHuddleEvent?.({
      type: 'huddle.state',
      teamId: effectiveTeamId,
      channelId: activeCh,
      accountId: meAccountId,
      muted: nextMuted,
      ...(nextMuted ? { speaking: false } : {}),
    });
  }, [muted, attachAudioAnalyser, meAccountId, sendOfferToPeer, bridge, effectiveTeamId, onLocalHuddleEvent]);

  const handleToggleScreenShare = useCallback(async () => {
    const activeCh = joinedChannelIdRef.current;
    if (!activeCh) return;
    if (screenSharing) {
      await stopScreenShareInternal(true);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      setNotice('Screen sharing is unavailable on this device.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const videoTrack = stream.getVideoTracks()[0];
      if (!videoTrack) {
        setNotice('No screen source was selected.');
        return;
      }
      localScreenRef.current = stream;
      setLocalScreenStream(stream);
      setScreenSharing(true);
      setNotice(null);

      videoTrack.onended = () => {
        void stopScreenShareInternal(true);
      };

      for (const [peerId, pc] of peersRef.current.entries()) {
        const sender = pc.addTrack(videoTrack, stream);
        screenSendersRef.current.set(peerId, sender);
        void sendOfferToPeer(activeCh, peerId);
      }

      void bridge
        .updateHuddleState?.({
          teamId: effectiveTeamId,
          channelId: activeCh,
          screenSharing: true,
        })
        .catch(() => undefined);
      onLocalHuddleEvent?.({
        type: 'huddle.state',
        teamId: effectiveTeamId,
        channelId: activeCh,
        accountId: meAccountId,
        screenSharing: true,
      });
    } catch {
      setNotice('Screen sharing was cancelled or permission was denied.');
    }
  }, [screenSharing, stopScreenShareInternal, sendOfferToPeer, bridge, effectiveTeamId, meAccountId, onLocalHuddleEvent]);

  const handleAddNoteBullet = useCallback(() => {
    const clean = noteInput.trim();
    if (!clean) return;
    setNoteBullets((prev) => [...prev, clean]);
    setNoteInput('');
  }, [noteInput]);

  const handleLeave = useCallback(async () => {
    const activeCh = joinedChannelIdRef.current;
    if (!activeCh) return;

    const endedAtMs = Date.now();
    const durationSeconds = startedAtMsRef.current > 0 ? Math.max(1, Math.round((endedAtMs - startedAtMsRef.current) / 1000)) : 0;
    const channelName = joinedChannelMeta?.slug || joinedChannelMeta?.name || activeCh;
    const participantNames = [...participantsSeenRef.current.values()];
    const shouldSaveNote = autoNotes || noteBullets.length > 0;
    const capturedBullets = [...noteBullets];

    cleanupMediaAndPeers();
    setJoinedChannelId(null);
    setNotice(null);

    void bridge.leaveHuddle?.({ teamId: effectiveTeamId, channelId: activeCh }).catch(() => undefined);
    onLocalHuddleEvent?.({
      type: 'huddle.left',
      teamId: effectiveTeamId,
      channelId: activeCh,
      accountId: meAccountId,
    });

    if (shouldSaveNote) {
      const tasks = capturedBullets
        .filter((b) => /^(?:todo|task|action):/i.test(b))
        .map((b) => ({ text: b.replace(/^(?:todo|task|action):\s*/i, '').trim() }))
        .filter((t) => Boolean(t.text));
      const notesOnly = capturedBullets.filter((b) => !/^(?:todo|task|action):/i.test(b));
      const md = buildHuddleNoteMarkdown({
        channelName,
        startedAt: startedAtMsRef.current || endedAtMs,
        endedAt: endedAtMs,
        durationSeconds,
        participants: participantNames,
        bullets: notesOnly,
        tasks,
      });

      try {
        let savedPath = '';
        if (bridge.saveHuddleRecap) {
          const res = await bridge.saveHuddleRecap({
            teamId: effectiveTeamId,
            channelName,
            noteMarkdown: md,
          });
          savedPath = res.path;
        } else if (window.nv?.notes?.create) {
          savedPath = await window.nv.notes.create(`Meetings/Huddle ${channelName}.md`, md);
        }
        if (savedPath) {
          setSavedRecap({ path: savedPath, channelName });
          toast(`Saved huddle meeting note to ${savedPath}.`);
        }
      } catch {
        toast('Left huddle. Meeting note could not be saved.');
      }
    }
  }, [
    joinedChannelMeta,
    autoNotes,
    noteBullets,
    cleanupMediaAndPeers,
    bridge,
    effectiveTeamId,
    onLocalHuddleEvent,
    meAccountId,
  ]);

  const activeScreenStage = localScreenStream
    ? { label: `Sharing your screen`, stream: localScreenStream, isLocal: true }
    : remoteScreen
      ? { label: `${remoteScreen.name} is sharing their screen`, stream: remoteScreen.stream, isLocal: false }
      : null;

  const displayParticipants: HuddleParticipant[] = useMemo(() => {
    if (joinedChannelId) {
      if (joinedHuddle && joinedHuddle.participants.length > 0) return joinedHuddle.participants;
      return [
        {
          accountId: meAccountId,
          name: meName,
          muted,
          screenSharing,
          speaking: Boolean(speakingByAccount[meAccountId]),
          joinedAt: String(startedAtMsRef.current),
        },
      ];
    }
    return activeChannelHuddle?.participants ?? [];
  }, [joinedChannelId, joinedHuddle, activeChannelHuddle, meAccountId, meName, muted, screenSharing, speakingByAccount]);

  const showActiveBanner = !joinedChannelId && activeChannelHuddle && activeChannelHuddle.participants.length > 0;
  const showJoinedDock = Boolean(joinedChannelId);

  if (!showJoinedDock && !showActiveBanner && !savedRecap) {
    return null;
  }

  return (
    <>
      {showJoinedDock && (
        <section className="ch-huddle-dock" aria-label="Active channel huddle">
          <div className="ch-huddle-bar">
            <div className="ch-huddle-identity">
              <span className="ch-huddle-live-pill">
                <span className="tc-huddle-live-dot" aria-hidden="true" />
                <span>Live</span>
              </span>
              <span className="ch-huddle-title">#{joinedChannelMeta?.slug || joinedChannelId}</span>
              <span className="ch-huddle-timer" aria-label="Huddle duration">
                {formatHuddleDuration(elapsedSeconds)}
              </span>
              <span className="ch-huddle-enc" title="End-to-end encrypted channel huddle">
                <Icon name="lock" size={11} />
                <span>Encrypted</span>
              </span>
            </div>

            <div className="ch-huddle-roster" aria-label="Huddle participants">
              {displayParticipants.map((p) => {
                const speaking = Boolean(speakingByAccount[p.accountId] ?? p.speaking) && !p.muted;
                const tone = memberTone(p.name, members);
                return (
                  <div
                    key={p.accountId}
                    className={`ch-huddle-peer${speaking ? ' is-speaking' : ''}`}
                    title={`${p.name}${p.muted ? ' (muted)' : speaking ? ' (speaking)' : ''}`}
                  >
                    <span className="ch-huddle-avatar-wrap">
                      <span className="biz-team-avatar is-sm" data-tone={tone} aria-hidden="true">
                        <span className="biz-team-avatar-letters">{personInitials(p.name)}</span>
                      </span>
                    </span>
                    <span className="ch-huddle-peer-name">{p.accountId === meAccountId ? 'You' : p.name}</span>
                    {p.muted && (
                      <span className="ch-huddle-peer-flag is-muted" title="Muted">
                        <Icon name="mic" size={11} />
                      </span>
                    )}
                    {p.screenSharing && (
                      <span className="ch-huddle-peer-flag is-sharing" title="Sharing screen">
                        <Icon name="present" size={11} />
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="ch-huddle-controls" role="toolbar" aria-label="Huddle controls">
              <button
                type="button"
                className={`ch-huddle-btn${muted ? ' is-muted' : ''}`}
                aria-pressed={muted}
                onClick={() => void handleToggleMute()}
              >
                <Icon name="mic" size={13} />
                <span>{muted ? 'Unmute' : 'Mute'}</span>
              </button>

              <button
                type="button"
                className={`ch-huddle-btn${screenSharing ? ' is-active' : ''}`}
                aria-pressed={screenSharing}
                onClick={() => void handleToggleScreenShare()}
              >
                <Icon name="present" size={13} />
                <span>{screenSharing ? 'Stop sharing' : 'Share screen'}</span>
              </button>

              <button
                type="button"
                className={`ch-huddle-btn${autoNotes ? ' is-active' : ''}`}
                aria-pressed={autoNotes}
                title="Automatically save a plain Markdown meeting note to Meetings when you leave"
                onClick={() => setAutoNotes((v) => !v)}
              >
                <Icon name="notes" size={13} />
                <span>Auto-notes</span>
              </button>

              <button
                type="button"
                className="ch-huddle-btn is-leave"
                onClick={() => void handleLeave()}
              >
                <Icon name="close" size={13} />
                <span>Leave</span>
              </button>
            </div>
          </div>

          {notice && (
            <div className="ch-huddle-notice" role="status">
              <span>{notice}</span>
              <button
                type="button"
                className="ch-huddle-bullet-remove"
                aria-label="Dismiss huddle notice"
                onClick={() => setNotice(null)}
              >
                <Icon name="close" size={12} />
              </button>
            </div>
          )}

          {autoNotes && (
            <div className="ch-huddle-notes-panel" role="region" aria-label="Huddle auto-notes">
              <form
                className="ch-huddle-notes-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAddNoteBullet();
                }}
              >
                <input
                  type="text"
                  className="input ch-huddle-notes-input"
                  placeholder="Jot a recap note or start with Task: to capture an action item..."
                  aria-label="Add a huddle note bullet"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (isEnterKey(e)) {
                      e.preventDefault();
                      handleAddNoteBullet();
                    }
                  }}
                />
                <button type="submit" className="button small" disabled={!noteInput.trim()}>
                  Add note
                </button>
              </form>
              {noteBullets.length > 0 && (
                <ul className="ch-huddle-bullets">
                  {noteBullets.map((bullet, idx) => (
                    <li key={`${idx}-${bullet.slice(0, 12)}`} className="ch-huddle-bullet-chip">
                      <span>{bullet}</span>
                      <button
                        type="button"
                        className="ch-huddle-bullet-remove"
                        aria-label="Remove note bullet"
                        onClick={() => setNoteBullets((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Icon name="close" size={11} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {activeScreenStage && (
            <div className={`ch-screen-stage${screenExpanded ? ' is-expanded' : ''}`} role="region" aria-label="Shared screen preview">
              <div className="ch-screen-stage-head">
                <span className="ch-screen-stage-label">
                  <Icon name="present" size={13} />
                  <span>{activeScreenStage.label}</span>
                </span>
                <button
                  type="button"
                  className="button small quiet"
                  onClick={() => setScreenExpanded((v) => !v)}
                >
                  <Icon name={screenExpanded ? 'collapse' : 'expand'} size={12} />
                  <span>{screenExpanded ? 'Collapse' : 'Expand'}</span>
                </button>
              </div>
              <ScreenPreviewVideo stream={activeScreenStage.stream} muted={activeScreenStage.isLocal} />
            </div>
          )}

          {Object.entries(remoteAudioStreams).map(([peerId, stream]) => (
            <RemoteAudioTrack key={peerId} stream={stream} />
          ))}
        </section>
      )}

      {showActiveBanner && activeChannel && (
        <section className="ch-huddle-dock" aria-label="Live huddle in this channel">
          <div className="ch-huddle-bar">
            <div className="ch-huddle-identity">
              <span className="ch-huddle-live-pill">
                <span className="tc-huddle-live-dot" aria-hidden="true" />
                <span>Live</span>
              </span>
              <span className="ch-huddle-title">Huddle in #{activeChannel.slug || activeChannel.name}</span>
              <span className="ch-huddle-count">
                {displayParticipants.length === 1 ? '1 teammate in huddle' : `${displayParticipants.length} teammates in huddle`}
              </span>
            </div>

            <div className="ch-huddle-roster">
              {displayParticipants.slice(0, 6).map((p) => {
                const tone = memberTone(p.name, members);
                return (
                  <div key={p.accountId} className="ch-huddle-peer" title={p.name}>
                    <span className="biz-team-avatar is-sm" data-tone={tone} aria-hidden="true">
                      <span className="biz-team-avatar-letters">{personInitials(p.name)}</span>
                    </span>
                    <span className="ch-huddle-peer-name">{p.name}</span>
                  </div>
                );
              })}
            </div>

            <div className="ch-huddle-controls">
              <button
                type="button"
                className="ch-huddle-btn is-primary"
                disabled={joining}
                onClick={() => void handleJoin(activeChannel.id)}
              >
                <Icon name="audio" size={13} />
                <span>{joining ? 'Joining...' : 'Join huddle'}</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {savedRecap && (
        <div className="ch-recap-ribbon" role="status">
          <span className="ch-recap-ribbon-copy">
            <Icon name="notes" size={14} />
            <span>Huddle meeting note saved to {savedRecap.path}</span>
          </span>
          <span className="ch-recap-ribbon-actions">
            <button
              type="button"
              className="button small primary"
              onClick={(event) => openEntity({ kind: 'meeting', path: savedRecap.path }, { event })}
            >
              Open meeting note
            </button>
            <button
              type="button"
              className="button small quiet"
              onClick={() => setSavedRecap(null)}
            >
              Dismiss
            </button>
          </span>
        </div>
      )}
    </>
  );
}
