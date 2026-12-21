import { Module } from '@nestjs/common';
import { SsrfService } from './ssrf.service';

@Module({
  providers: [SsrfService],
  exports: [SsrfService],
})
export class SsrfModule {}
