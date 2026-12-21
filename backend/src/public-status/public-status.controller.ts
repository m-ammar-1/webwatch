import { Controller, Get, Param } from '@nestjs/common';
import { PublicStatusService } from './public-status.service';

/**
 * Unauthenticated controller serving public status pages by unique slug.
 */
@Controller('public/status')
export class PublicStatusController {
  constructor(private readonly publicStatusService: PublicStatusService) {}

  @Get(':slug')
  getPublicStatus(@Param('slug') slug: string) {
    return this.publicStatusService.getPublicStatusBySlug(slug);
  }
}
