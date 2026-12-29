// The list of keys (index.html has it): "Controls" on the start screen and beside the mouse button, and H on the way. The
// game waits meanwhile. The few that everybody needs are on it at once, the others under "More keys".

const $ = (id: string) => document.getElementById(id)!;

export class KeyList {
  on = false;
  private sheet = $('keys');

  /** (made before all that listens for keys: while it is open it gets them first) */
  constructor(private o: { onOpen: () => void; onClose: () => void }) {
    addEventListener('keydown', (e) => this.key(e), true);
    // (each gives up the focus, or Space and Enter would press it again)
    for (const b of document.querySelectorAll<HTMLButtonElement>('.do-keys')) b.addEventListener('click', () => { b.blur(); this.open(); });
    $('keys-close').addEventListener('click', () => this.close());
    this.sheet.addEventListener('click', (e) => { if (e.target === this.sheet) this.close(); });
  }

  open() {
    if (this.on) return;
    this.on = true;
    this.sheet.classList.add('on');
    $('keys-close').focus();
    this.o.onOpen();
  }

  private close() {
    if (!this.on) return;
    this.on = false;
    $('keys-close').blur();
    this.sheet.classList.remove('on');
    this.o.onClose();
  }

  private key(e: KeyboardEvent) {
    if (!this.on || e.ctrlKey || e.metaKey || e.altKey) return;
    // (Tab, and Enter and Space on what has the focus, are the browser's)
    e.stopImmediatePropagation();
    if ((e.code === 'Escape' || e.code === 'KeyH') && !e.repeat) this.close();
  }
}
