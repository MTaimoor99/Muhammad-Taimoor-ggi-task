import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ChatMessage } from '../domain/chat-message.entity';
import type { ChatMessage as PrismaChatMessage } from '../../generated/prisma/client';

interface CreateChatMessageInput {
  userId: string;
  question: string;
  answer: string;
  tokens: number;
  bundleId?: string | null;
}

@Injectable()
export class ChatMessageRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateChatMessageInput): Promise<ChatMessage> {
    const record = await this.prisma.chatMessage.create({ data: input });
    return this.toDomain(record);
  }

  async findByUser(userId: string): Promise<ChatMessage[]> {
    const records = await this.prisma.chatMessage.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });
    return records.map((record) => this.toDomain(record));
  }

  private toDomain(record: PrismaChatMessage): ChatMessage {
    return new ChatMessage(
      record.id,
      record.question,
      record.answer,
      record.tokens,
      record.createdAt,
      record.bundleId,
    );
  }
}
