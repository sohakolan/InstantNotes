import N from './native/notes.spec';
interface Reply { id: i32; value: string; error: string }
let next: i32 = 0;
const pending = new Map<i32, (reply: Reply) => void>();
export function request(command: string, args: string = '{}'): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const id = ++next;
    pending.set(id, (reply: Reply) => { if (reply.error !== '') reject(new Error(reply.error)); else resolve(reply.value); });
    N.request(id, command, args);
  });
}
export function poll(): void {
  const replies = JSON.parse(N.events()) as Reply[];
  for (const reply of replies) {
    const done = pending.get(reply.id);
    if (done !== undefined) { pending.delete(reply.id); done(reply); }
  }
}
export function clipboardRevision(): number { return N.clipboardRevision(); }

export function isActive(): boolean { return N.active(); }
export function positionPanel(width: number): void { N.panel(width); }
