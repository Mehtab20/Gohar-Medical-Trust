import { Global, Module } from "@nestjs/common";
import { RequestContext } from "./request-context.service";

@Global()
@Module({
  providers: [RequestContext],
  exports: [RequestContext],
})
export class CommonModule {}
