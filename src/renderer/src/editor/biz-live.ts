import { StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet } from '@codemirror/view';
import type { LiveCursor } from '../../../shared/biz-live-wire';
import { memberTone, personTone } from '../../../shared/biz-team-helpers';
import { peopleInSpace } from '../components/teams/TeamEntry';
import { liveDocs } from '../state/biz-live';

export const peerTone = (id: string, name?: string, path?: string) => {
  if (name && path) {
    const members = peopleInSpace(path);
    if (members.length) return memberTone(name, members);
  }
  return name ? personTone(name) : personTone(id);
};

export function keepLineEnds(text: string, previous: string | undefined): string {
  return previous?.includes('\r\n') && !/(?<!\r)\n/.test(previous) ? text.replace(/\n/g, '\r\n') : text;
}

const setPeers = StateEffect.define<{ peers: readonly LiveCursor[]; highlighted: string | null; path: string }>();

class PeerCaret extends WidgetType {
  constructor(readonly peer: LiveCursor, readonly tone: number, readonly highlighted: boolean) {
    super();
  }
  eq(other: PeerCaret): boolean {
    return this.peer.id === other.peer.id && this.peer.name === other.peer.name && this.tone === other.tone && this.highlighted === other.highlighted;
  }
  toDOM(): HTMLElement {
    const marker = document.createElement('span');
    marker.className = `biz-live-caret${this.highlighted ? ' is-highlighted' : ''}`;
    marker.dataset.tone = String(this.tone);
    marker.setAttribute('aria-hidden', 'true');
    const name = document.createElement('span');
    name.textContent = this.peer.name;
    marker.append(name);
    return marker;
  }
}

const marks = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    const payload = tr.effects.find((effect) => effect.is(setPeers))?.value;
    if (!payload) return value.map(tr.changes);
    const limit = tr.state.doc.length;
    const ranges = payload.peers.flatMap((peer) => {
      if (peer.anchor === null || peer.head === null || peer.head > limit || peer.anchor > limit) return [];
      const tone = peerTone(peer.id, peer.name, payload.path);
      const caret = Decoration.widget({ widget: new PeerCaret(peer, tone, payload.highlighted === peer.id), side: 1 }).range(peer.head);
      if (peer.anchor === peer.head) return [caret];
      return [
        Decoration.mark({ class: 'biz-live-selection', attributes: { 'data-tone': String(tone) } }).range(Math.min(peer.anchor, peer.head), Math.max(peer.anchor, peer.head)),
        caret,
      ];
    });
    return Decoration.set(ranges, true);
  },
  provide: (field) => EditorView.decorations.from(field),
});

export function liveEditor(path: string): Extension {
  return [
    marks,
    ViewPlugin.fromClass(class {
      private queued = false;
      private destroyed = false;
      private peers: readonly LiveCursor[] = [];
      private highlighted: string | null = null;
      private highlightTimer: ReturnType<typeof setTimeout> | undefined;
      private readonly off: () => void;
      private readonly offJump: () => void;
      private end: ReturnType<typeof setTimeout> | undefined;

      constructor(readonly view: EditorView) {
        this.off = liveDocs.watch(path, (peers) => {
          this.peers = peers;
          this.schedule();
        });
        this.offJump = liveDocs.onJump(path, (peerId) => {
          const target = this.peers.find((p) => p.id === peerId);
          if (!target || target.head === null) return;
          const pos = Math.max(0, Math.min(target.head, this.view.state.doc.length));
          this.highlighted = peerId;
          clearTimeout(this.highlightTimer);
          this.highlightTimer = setTimeout(() => {
            this.highlighted = null;
            this.schedule();
          }, 1600);
          this.view.dispatch({
            effects: [
              setPeers.of({ peers: this.peers, highlighted: this.highlighted, path }),
              EditorView.scrollIntoView(pos, { y: 'center' }),
            ],
          });
        });
      }

      private schedule(): void {
        if (this.queued) return;
        this.queued = true;
        queueMicrotask(() => {
          this.queued = false;
          if (!this.destroyed) {
            this.view.dispatch({ effects: setPeers.of({ peers: this.peers, highlighted: this.highlighted, path }) });
          }
        });
      }

      update(change: import('@codemirror/view').ViewUpdate): void {
        if (!change.selectionSet && !change.focusChanged) return;
        const { anchor, head } = change.state.selection.main;
        liveDocs.select(path, this.view.hasFocus ? { anchor, head } : null);
      }

      composition(on: boolean): void {
        clearTimeout(this.end);
        if (on) liveDocs.composing(path, this.view, true);
        else this.end = setTimeout(() => liveDocs.composing(path, this.view, false));
      }

      destroy(): void {
        this.destroyed = true;
        clearTimeout(this.end);
        clearTimeout(this.highlightTimer);
        this.off();
        this.offJump();
        liveDocs.composing(path, this.view, false);
        if (this.view.hasFocus) liveDocs.select(path, null);
      }
    }, {
      eventHandlers: {
        compositionstart() { this.composition(true); },
        compositionend() { this.composition(false); },
      },
    }),
  ];
}
