import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { ChatController } from './chat.controller';
import { ChatMessageRepository } from './repositories/chat-message.repository';
import { ChatService } from './services/chat.service';
import { MockOpenAiService } from './services/mock-openai.service';

@Module({
  imports: [AuthModule, UsersModule],
  controllers: [ChatController],
  providers: [ChatService, ChatMessageRepository, MockOpenAiService],
})
export class ChatModule {}
