// The worker that works the halls out (hallmake.ts), beside the game and out of its way.
import { atOnce } from './breath';
import { given, making } from './hallmake';

const me = self as unknown as { onmessage: (e: MessageEvent<{ which: number; low: boolean }>) => void; postMessage: (m: unknown, give: Transferable[]) => void };
me.onmessage = ({ data: { which, low } }) => {
  const made = atOnce(making(which, low));
  me.postMessage(made, given(made));
};
