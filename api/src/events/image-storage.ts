import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

const EXTENSIONS: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
};

// Saves uploaded pictures in UPLOAD_DIR. main.ts serves that folder at /uploads.
// On the VPS (week 14) this folder is a Docker volume; a bigger app would use
// object storage (S3 or similar) behind the same two methods.
@Injectable()
export class ImageStorage {
  private readonly dir: string;

  constructor(config: ConfigService) {
    this.dir = resolve(config.getOrThrow<string>('UPLOAD_DIR'));
  }

  async save(file: Express.Multer.File): Promise<string> {
    // Our own random name: never the client's file name, which could be
    // "../../main.js" or overwrite someone else's picture
    const name = randomUUID() + EXTENSIONS[file.mimetype];
    await mkdir(this.dir, { recursive: true });
    await writeFile(join(this.dir, name), file.buffer);
    return `/uploads/${name}`;
  }

  async remove(url: string): Promise<void> {
    await rm(join(this.dir, basename(url)), { force: true });
  }
}
