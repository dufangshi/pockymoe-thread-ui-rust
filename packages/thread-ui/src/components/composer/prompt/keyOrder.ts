const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

const controlKey =
  /^(?:Alt|AltGraph|CapsLock|Control|Fn|FnLock|Meta|NumLock|ScrollLock|Shift|Enter|Tab|Escape|Delete|Insert|Home|End|PageUp|PageDown|Arrow(?:Up|Down|Left|Right)|F\d{1,2}|ContextMenu|Compose|Dead|Process|Unidentified)$/;

interface PendingUnit {
  readonly key: string;
  readonly text: string;
  readonly order: number;
  readonly final: boolean;
  live: boolean;
}

export class KeyOrder {
  private units: PendingUnit[] = [];
  private barriers: number[] = [];
  private barrierUsed = false;
  private order = 0;
  private readonly settled = new Map<string, number>();

  get hasPendingText(): boolean {
    return this.units.some(unit => unit.live);
  }

  reset(): void {
    this.units = [];
    this.barriers = [];
    this.barrierUsed = false;
    this.settled.clear();
  }

  down(key: string): void {
    this.order += 1;
    if (key === "Backspace") {
      if (this.barrierUsed) this.barriers = [];
      this.barrierUsed = false;
      this.barriers.push(this.order);
      return;
    }
    if (controlKey.test(key)) return;
    if (!this.units.some((unit) => unit.key === key)) this.settled.delete(key);
    for (let index = 0; index < key.length; index += 1) {
      this.units.push({
        key,
        text: key.charAt(index),
        order: this.order,
        final: index === key.length - 1,
        live: true,
      });
    }
  }

  up(key: string): void {
    if (key === "Backspace") {
      this.barriers = [];
      this.barrierUsed = false;
      return;
    }
    const settledCount = this.settled.get(key) ?? 0;
    if (settledCount > 0) {
      if (settledCount === 1) this.settled.delete(key);
      else this.settled.set(key, settledCount - 1);
    } else {
      const order = this.units.find(unit => unit.key === key)?.order;
      if (order !== undefined) this.units = this.units.filter(unit => unit.order !== order);
    }
  }

  backward(): boolean {
    const barrier = this.barriers[0];
    if (barrier === undefined) return false;
    if (this.barriers.length > 1) this.barriers.shift();
    else this.barrierUsed = true;

    const candidates = this.units.filter((unit) => unit.live && unit.order < barrier);
    if (candidates.length === 0) return false;

    const text = candidates.map((unit) => unit.text).join("");
    const start = graphemes?.segment(text).containing(text.length - 1)?.index ?? text.length - (Array.from(text).at(-1)?.length ?? 1);
    for (const unit of candidates.slice(start)) unit.live = false;
    return true;
  }

  insert(data: string): string {
    if (this.units.length === 0) return data;
    const expected = this.units.map((unit) => unit.text).join("");
    // Match the editor's plain-text serialization of browser spaces.
    if (!expected.replaceAll('\u00a0', ' ').startsWith(data.replaceAll('\u00a0', ' '))) {
      this.reset();
      return data;
    }
    const received = this.units.splice(0, data.length);
    for (const unit of received) {
      if (unit.final) this.settled.set(unit.key, (this.settled.get(unit.key) ?? 0) + 1);
    }
    return received
      .map((unit, index) => unit.live ? data.charAt(index) : '')
      .join("");
  }
}
