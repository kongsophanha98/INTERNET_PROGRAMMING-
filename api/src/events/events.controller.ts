import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  ParseFilePipeBuilder,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { EventsService } from './events.service.js';
import { CreateEventDto } from './dto/create-event.dto.js';
import { UpdateEventDto } from './dto/update-event.dto.js';
import { ListEventsQuery } from './dto/list-events.query.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { Roles, RolesGuard } from '../auth/roles.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../auth/auth-user.js';

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB

// The controller maps HTTP to service calls: no business rules here.
@ApiTags('Events')
@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  findAll(@Query() query: ListEventsQuery) {
    return this.events.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.events.findOne(id);
  }

  // Reading is public. Writing needs a token (401 without) and the ORGANISER role (403 without).
  @Post() // 201 Created by default
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(['ORGANISER'])
  create(@Body() dto: CreateEventDto, @CurrentUser() user: AuthUser) {
    return this.events.create(dto, user);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(['ORGANISER'])
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateEventDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.events.update(id, dto, user);
  }

  @Delete(':id')
  @ApiBearerAuth()
  @HttpCode(204) // success, nothing to send back
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(['ORGANISER'])
  async remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    await this.events.remove(id, user);
  }

  // multipart/form-data with one field "image". Multer keeps the file in memory
  // (at most 2 MB, larger is refused with 413), the pipe checks its real type.
  @Post(':id/image')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(['ORGANISER'])
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { image: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
    }),
  )
  setImage(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile(
      new ParseFilePipeBuilder()
        // Reads the first bytes of the file (the "magic number"), so a text
        // file renamed to photo.png is refused, whatever its Content-Type says
        .addFileTypeValidator({ fileType: /^image\/(png|jpeg|webp)$/ })
        .build({ errorHttpStatusCode: 400 }),
    )
    file: Express.Multer.File,
    @CurrentUser() user: AuthUser,
  ) {
    return this.events.setImage(id, file, user);
  }
}
