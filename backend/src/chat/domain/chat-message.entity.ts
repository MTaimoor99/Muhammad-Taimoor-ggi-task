export class ChatMessage {
  constructor(
    public readonly id: string,
    public readonly question: string,
    public readonly answer: string,
    public readonly tokens: number,
    public readonly createdAt: Date,
    /** Null when paid from the free monthly quota. */
    public readonly bundleId: string | null,
  ) {}
}
