import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/** Append-only JSON-lines log that drops records older than keepMs when loaded. */
export class JsonlStore<T extends { at: number }> {
  constructor(
    private readonly file: string,
    private readonly keepMs: number
  ) {
    mkdirSync(dirname(file), { recursive: true })
  }

  load(now: number): T[] {
    if (!existsSync(this.file)) return []
    const items: T[] = []
    for (const line of readFileSync(this.file, 'utf8').split('\n')) {
      if (!line) continue
      try {
        const item = JSON.parse(line) as T
        if (now - item.at <= this.keepMs) items.push(item)
      } catch {
        // A torn last line from a crash is expected; skip it.
      }
    }
    writeAtomic(this.file, items.map((i) => JSON.stringify(i) + '\n').join(''))
    return items
  }

  append(item: T): void {
    appendFileSync(this.file, JSON.stringify(item) + '\n')
  }
}

export class JsonFile<T> {
  constructor(private readonly file: string) {
    mkdirSync(dirname(file), { recursive: true })
  }

  read(fallback: T): T {
    try {
      return { ...fallback, ...(JSON.parse(readFileSync(this.file, 'utf8')) as T) }
    } catch {
      return fallback
    }
  }

  readArray<U>(): U[] {
    try {
      const v = JSON.parse(readFileSync(this.file, 'utf8')) as unknown
      return Array.isArray(v) ? (v as U[]) : []
    } catch {
      return []
    }
  }

  write(value: unknown): void {
    writeAtomic(this.file, JSON.stringify(value, null, 2))
  }
}

function writeAtomic(file: string, data: string): void {
  writeFileSync(file + '.tmp', data)
  renameSync(file + '.tmp', file)
}
