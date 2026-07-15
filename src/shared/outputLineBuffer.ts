export const DEFAULT_MAX_OUTPUT_LINES = 5000;
export const MIN_MAX_OUTPUT_LINES = 100;
export const MAX_MAX_OUTPUT_LINES = 100000;
export const MAX_OUTPUT_LINE_LENGTH = 65536;

export class OutputLineBuffer {
  private lines: Array<string | undefined>;
  private start = 0;
  private size = 0;
  private currentLine = '';
  private maxLines: number;

  constructor(maxLines: number) {
    this.maxLines = this.normalizeMaxLines(maxLines);
    this.lines = new Array(this.maxLines);
  }

  append(data: string): void {
    if (!data) return;

    const parts = data.split('\n');
    for (let index = 0; index < parts.length; index += 1) {
      this.appendToCurrentLine(parts[index]);

      if (index < parts.length - 1) {
        const completedLine = this.currentLine + '\n';
        this.currentLine = '';
        this.pushCompletedLine(completedLine);
      }
    }

    this.trimCompletedLines(this.currentLine ? this.maxLines - 1 : this.maxLines);
  }

  clear(): void {
    this.lines = new Array(this.maxLines);
    this.start = 0;
    this.size = 0;
    this.currentLine = '';
  }

  setMaxLines(maxLines: number): void {
    const normalizedMaxLines = this.normalizeMaxLines(maxLines);
    if (normalizedMaxLines === this.maxLines) return;

    const retainedLines = this.getCompletedLines();
    const completedLimit = normalizedMaxLines - (this.currentLine ? 1 : 0);
    const trimmedLines = completedLimit > 0
      ? retainedLines.slice(-completedLimit)
      : [];

    this.maxLines = normalizedMaxLines;
    this.lines = new Array(this.maxLines);
    this.start = 0;
    this.size = 0;

    trimmedLines.forEach((line) => this.pushCompletedLine(line));
  }

  toString(): string {
    return this.getCompletedLines().join('') + this.currentLine;
  }

  private appendToCurrentLine(data: string): void {
    if (!data) return;

    if (data.length >= MAX_OUTPUT_LINE_LENGTH) {
      this.currentLine = data.slice(-MAX_OUTPUT_LINE_LENGTH);
      return;
    }

    const availableLength = MAX_OUTPUT_LINE_LENGTH - data.length;
    this.currentLine = this.currentLine.slice(-availableLength) + data;
  }

  private pushCompletedLine(line: string): void {
    if (this.size < this.maxLines) {
      const targetIndex = (this.start + this.size) % this.maxLines;
      this.lines[targetIndex] = line;
      this.size += 1;
      return;
    }

    this.lines[this.start] = line;
    this.start = (this.start + 1) % this.maxLines;
  }

  private trimCompletedLines(limit: number): void {
    while (this.size > limit) {
      this.lines[this.start] = undefined;
      this.start = (this.start + 1) % this.maxLines;
      this.size -= 1;
    }
  }

  private getCompletedLines(): string[] {
    const result: string[] = [];
    for (let index = 0; index < this.size; index += 1) {
      const line = this.lines[(this.start + index) % this.maxLines];
      if (line !== undefined) {
        result.push(line);
      }
    }
    return result;
  }

  private normalizeMaxLines(maxLines: number): number {
    if (!Number.isFinite(maxLines)) return DEFAULT_MAX_OUTPUT_LINES;
    return Math.max(1, Math.floor(maxLines));
  }
}
