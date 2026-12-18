declare module "saxen" {
  export class Parser {
    on(event: "openTag", listener: (name: string) => void): void;
    on(event: "text", listener: (value: string, decode: (value: string) => string) => void): void;
    on(event: "cdata", listener: (value: string) => void): void;
    on(event: "closeTag" | "warn" | "error" | "attention", listener: () => void): void;
    parse(xml: string): void;
  }
}
