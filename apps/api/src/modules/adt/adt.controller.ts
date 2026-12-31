import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AdtService } from "./adt.service";
import {
  AvailableBedsQuery,
  CreateAdmissionDto,
  DischargeAdmissionDto,
  ListAdmissionsQuery,
  TransferAdmissionDto,
} from "./dto/adt.dto";

@ApiTags("adt")
@ApiBearerAuth()
@Controller("adt")
export class AdtController {
  constructor(private readonly adt: AdtService) {}

  @Get("overview")
  @RequirePermissions("adt.view")
  @ApiOperation({ summary: "Ward occupancy, bed totals and active admission counts" })
  overview(@CurrentUser() user: AuthenticatedUser) {
    return this.adt.overview(user);
  }

  @Get("admissions")
  @RequirePermissions("adt.view")
  @ApiOperation({ summary: "List admissions with filters and pagination" })
  listAdmissions(@CurrentUser() user: AuthenticatedUser, @Query() query: ListAdmissionsQuery) {
    return this.adt.listAdmissions(user, {
      status: query.status,
      departmentId: query.departmentId,
      search: query.search?.trim() || undefined,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 25,
    });
  }

  @Get("admissions/:id")
  @RequirePermissions("adt.view")
  @ApiOperation({ summary: "One admission with its movement timeline" })
  getAdmission(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.adt.getAdmission(user, id);
  }

  @Get("patients/:patientId/admissions")
  @RequirePermissions("adt.view")
  @ApiOperation({ summary: "Admission history for one patient" })
  patientAdmissions(
    @CurrentUser() user: AuthenticatedUser,
    @Param("patientId", new ParseUUIDPipe()) patientId: string,
  ) {
    return this.adt.listPatientAdmissions(user, patientId);
  }

  @Get("available-beds")
  @RequirePermissions("adt.view")
  @ApiOperation({ summary: "Available beds with room and department details" })
  availableBeds(@CurrentUser() user: AuthenticatedUser, @Query() query: AvailableBedsQuery) {
    return this.adt.availableBeds(user, {
      departmentId: query.departmentId,
      roomType: query.roomType,
    });
  }

  @Post("admissions")
  @RequirePermissions("adt.admit")
  @ApiOperation({ summary: "Admit a patient and allocate a bed" })
  admit(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateAdmissionDto) {
    return this.adt.admit(user, dto);
  }

  @Patch("admissions/:id/transfer")
  @RequirePermissions("adt.transfer")
  @ApiOperation({ summary: "Transfer an admitted patient to another bed" })
  transfer(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: TransferAdmissionDto,
  ) {
    return this.adt.transfer(user, id, dto);
  }

  @Patch("admissions/:id/discharge")
  @RequirePermissions("adt.discharge")
  @ApiOperation({ summary: "Discharge an admitted patient and free the bed" })
  discharge(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: DischargeAdmissionDto,
  ) {
    return this.adt.discharge(user, id, dto);
  }
}
