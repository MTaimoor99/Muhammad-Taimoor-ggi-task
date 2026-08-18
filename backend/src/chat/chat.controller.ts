import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { RequestUser } from '../auth/types/request-user';
import { AskQuestionDto } from './dto/ask-question.dto';
import { ChatService } from './services/chat.service';

@UseGuards(JwtAuthGuard)
@Controller('chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Get()
  getHistory(@CurrentUser() user: RequestUser) {
    return this.chatService.getHistory(user.id);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  ask(@CurrentUser() user: RequestUser, @Body() dto: AskQuestionDto) {
    return this.chatService.ask(user.id, dto.question);
  }
}
