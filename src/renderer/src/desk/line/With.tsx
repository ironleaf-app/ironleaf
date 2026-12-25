// What goes with the next question: files, and folders on this PC the assistant may read. Shown over the line while a
// conversation is in front, each with a way to take it back out.

import { useEffect, useState } from 'react';
import type { ModelsView } from '../../../../shared/types';
import { openMenu } from '../../components/Menu';
import { addChatFolder, attachFiles, removeAttachment, removeChatFolder, useChat } from '../../state/chat';
import { showError } from '../../state/store';
import { howMuch } from '../sheets/ask/After';
import { Tool } from '../kit/parts';

const folderName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

/** Whether the model answering is known not to see pictures. */
function useBlind(pictures: boolean): boolean {
  const [view, setView] = useState<ModelsView | null>(null);
  useEffect(() => {
    if (!pictures) return;
    void window.nv.models.view().then(setView, () => undefined);
    return window.nv.on.modelsChanged(setView);
  }, [pictures]);
  const now = view?.effective;
  return pictures && !!now && view!.connections.find((c) => c.id === now.provider)?.models.find((m) => m.id === now.model)?.images === false;
}

export function With() {
  const { attachments, folders } = useChat();
  const blind = useBlind(attachments.some((a) => a.ready?.kind === 'image' || a.ready?.kind === 'pages'));
  if (!attachments.length && !folders.length) return null;
  return (
    <div className="d-line-with">
      {folders.map((f) => (
        <span key={f} title={f}>
          <b>{folderName(f)}</b>
          <small>may be read</small>
          <Tool icon="close" size={12} name={`Don’t read ${folderName(f)}`} onClick={() => removeChatFolder(f)} />
        </span>
      ))}
      {attachments.map((a) => {
        const picture = a.ready?.kind === 'image' ? a.ready : a.ready?.kind === 'pages' ? a.ready.pages?.[0] : undefined;
        return (
          <span key={a.id} title={a.name}>
            {picture?.data && <img src={`data:${picture.mediaType};base64,${picture.data}`} alt="" />}
            <b>{a.name}</b>
            <small>{a.ready ? howMuch(a.ready) : 'being read'}</small>
            <Tool icon="close" size={12} name={`Leave out ${a.name}`} onClick={() => removeAttachment(a.id)} />
          </span>
        );
      })}
      {blind && <p role="status">This model can’t see pictures, only their names. Another can be chosen at the top of the conversation.</p>}
    </div>
  );
}

/** Adds something to the next question. */
export function AddTo({ then }: { then(): void }) {
  const files = () => {
    const pick = document.createElement('input');
    pick.type = 'file';
    pick.multiple = true;
    pick.onchange = () => {
      attachFiles([...(pick.files ?? [])]);
      then();
    };
    pick.click();
  };
  return (
    <Tool
      icon="paperclip"
      name="Send something with it"
      aria-haspopup="menu"
      onClick={(e) =>
        openMenu(e.currentTarget, [
          { label: 'Pictures or documents…', run: files },
          { label: 'A folder on this PC to read…', run: () => void addChatFolder().then(then, showError) },
        ])
      }
    />
  );
}
