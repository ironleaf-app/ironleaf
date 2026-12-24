// What fails never takes the window with it. A sheet that can't be drawn says so in its own place; a slip, a menu or a
// strip over the desk goes away, says so at the foot, and is tried again at the next press; the window itself has the
// last words. What was caught goes in the error log on this computer, and "Copy details" gives it to the person.
// Plain React and plain markup, reporting and copying best-effort: a guard can't lean on what may be what failed.

import { Children, Component, isValidElement, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  kind: 'page' | 'over' | 'app';
  name: string;
  /** Where the sheet is. One that failed gives way when the person moves on in it. */
  place?: string;
  /** Puts away what was open, so the next try starts clean. */
  onFail?(): void;
  /** Says it, for what has no place of its own to say it in. */
  say?(words: string, action: { label: string; run(): void }): void;
}
interface State {
  failed: boolean;
  copied: boolean;
}

/** What the desk said lately, by name: something that fails at every press says so once. */
const said = new Map<string, number>();
const QUIET = 30_000;

export class Guard extends Component<Props, State> {
  state: State = { failed: false, copied: false };
  private standing = false;
  private caught = { at: '', message: '', stack: '' };
  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }
  componentDidMount(): void {
    this.standing = true;
  }
  componentWillUnmount(): void {
    this.standing = false;
    this.wait(false);
  }
  componentDidUpdate(prev: Props, was: State): void {
    // Only one that had failed before the move stands down: a place that fails as it opens keeps its words.
    if (this.state.failed && was.failed && prev.place !== this.props.place) this.retry();
  }
  componentDidCatch(error: Error, info: ErrorInfo): void {
    const { kind, name, onFail, say } = this.props;
    console.error(`[ironleaf:${name}]`, error);
    try {
      const message = (error?.message || String(error)).slice(0, 2000);
      const components = info?.componentStack ?? '';
      this.caught = { at: new Date().toISOString(), message, stack: [error?.stack, components].filter(Boolean).join('\n').slice(0, 8000) };
      window.nv.errors.report({ kind, name, message, stack: (error?.stack ?? '').slice(0, 8000), ...(components ? { components: components.slice(0, 4000) } : {}) }).catch(() => {});
    } catch {
      // The words on screen don't wait for the log.
    }
    if (kind !== 'over') return;
    this.wait(true);
    try {
      onFail?.();
      if (Date.now() - (said.get(name) ?? 0) > QUIET) say?.('That couldn’t be shown. Your notes are safe.', { label: 'Copy details', run: this.copy });
      said.set(name, Date.now());
    } catch {
      // Nothing is left open but the message, and that is what failed.
    }
  }
  private wait(on: boolean): void {
    for (const e of ['pointerdown', 'keydown']) on ? window.addEventListener(e, this.retry, true) : window.removeEventListener(e, this.retry, true);
  }
  private retry = (): void => {
    this.wait(false);
    if (this.props.kind === 'app') window.location.reload();
    else if (this.standing) this.setState({ failed: false, copied: false });
  };
  /** Which part, when and what was caught. Never the words of a note. */
  private copy = (): void => {
    const { at, message, stack } = this.caught;
    const words = ['Something in Ironleaf could not be shown.', `Where: ${this.props.name}`, `When: ${at}`, '', message, stack].join('\n').trim();
    void navigator.clipboard?.writeText(words).then(() => this.standing && this.setState({ copied: true }), () => {});
  };
  render(): ReactNode {
    const { kind, children } = this.props;
    if (!this.state.failed) return children;
    if (kind === 'over') return null;
    return (
      <div className={kind === 'app' ? 'd-fell d-fell-all' : 'd-fell'} role="alert">
        <h1>{kind === 'app' ? 'Ironleaf couldn’t draw this window.' : 'This page couldn’t be shown.'}</h1>
        <p>Your notes are safe.</p>
        <div>
          <button type="button" className="d-btn" data-kind="main" onClick={this.retry}>Try again</button>
          <button type="button" className="d-btn" data-kind="quiet" onClick={this.copy}>{this.state.copied ? 'Copied' : 'Copy details'}</button>
        </div>
      </div>
    );
  }
}

/** One sheet's page. */
export function PageGuard({ children, name, place }: { children: ReactNode; name: string; place?: string }) {
  return <Guard kind="page" name={name} place={place}>{children}</Guard>;
}

/** The things that hang over the desk, each on its own: one that fails leaves the others, and the sheets, standing. */
export function EachGuard({ children, name, say, onFail }: Pick<Props, 'children' | 'name' | 'say' | 'onFail'>) {
  return Children.map(children, (c, i) => (isValidElement(c) ? <Guard kind="over" name={`${name} ${i + 1}`} say={say} onFail={onFail}>{c}</Guard> : c));
}
