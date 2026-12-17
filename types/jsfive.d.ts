declare module 'jsfive' {
  export class File {
    constructor(buffer: ArrayBuffer)
    get(name: string): {
      shape: number[]
      attrs: Record<string, unknown>
      value: number[]
    }
  }
}
