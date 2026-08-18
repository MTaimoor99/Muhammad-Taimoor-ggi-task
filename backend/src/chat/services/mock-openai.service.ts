import { Injectable } from '@nestjs/common';

const MIN_DELAY_MS = 400;
const MAX_DELAY_MS = 1200;

@Injectable()
export class MockOpenAiService {
  async ask(question: string): Promise<{ answer: string; tokens: number }> {
    await this.simulateLatency();

    const answer = `This is a mocked AI response to: "${question}"`;
    const tokens = Math.max(
      1,
      Math.ceil((question.length + answer.length) / 4),
    );

    return { answer, tokens };
  }

  private simulateLatency(): Promise<void> {
    const delay =
      MIN_DELAY_MS + Math.floor(Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS));
    return new Promise((resolve) => setTimeout(resolve, delay));
  }
}
