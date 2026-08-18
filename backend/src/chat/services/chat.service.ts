import { Injectable } from '@nestjs/common';
import { QuotaExceededException } from '../../common/exceptions/quota-exceeded.exception';
import { UsersRepository } from '../../users/repositories/users.repository';
import { ChatMessageRepository } from '../repositories/chat-message.repository';
import { MockOpenAiService } from './mock-openai.service';

@Injectable()
export class ChatService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly chatMessageRepository: ChatMessageRepository,
    private readonly mockOpenAi: MockOpenAiService,
  ) {}

  async ask(userId: string, question: string) {
    const user = await this.usersRepository.consumeFreeMessage(userId);
    if (!user) {
      throw new QuotaExceededException();
    }

    const { answer, tokens } = await this.mockOpenAi.ask(question);
    const message = await this.chatMessageRepository.create({
      userId,
      question,
      answer,
      tokens,
    });

    return { ...message, remainingMessages: user.messages };
  }

  async getHistory(userId: string) {
    const [user, messages] = await Promise.all([
      this.usersRepository.findById(userId),
      this.chatMessageRepository.findByUser(userId),
    ]);

    return {
      remainingMessages: user?.messages ?? 0,
      messages,
    };
  }
}
