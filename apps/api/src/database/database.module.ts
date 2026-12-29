import { Global, Module } from '@nestjs/common';
import { RlsContextService } from './rls-context.service';
import { RlsStartupCheckService } from './rls-startup-check.service';

@Global()
@Module({
  providers: [RlsContextService, RlsStartupCheckService],
  exports: [RlsContextService, RlsStartupCheckService],
})
export class DatabaseModule {}
