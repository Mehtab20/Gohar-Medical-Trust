import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator";
import type { AuthenticatedUser } from "../../common/types/authenticated-user";
import { AppointmentsService } from "./appointments.service";
import {
  AvailableSlotsQuery,
  CalendarAppointmentsQuery,
  CancelAppointmentDto,
  CreateAppointmentDto,
  CreateTimeOffDto,
  ListAppointmentsQuery,
  RescheduleAppointmentDto,
  SetDoctorScheduleDto,
  StatusActionDto,
  UpdateAppointmentDto,
  UpdateAppointmentStatusDto,
} from "./dto/appointment.dto";

@ApiTags("appointments")
@ApiBearerAuth()
@Controller("appointments")
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get()
  @RequirePermissions("appointments.view")
  @ApiOperation({ summary: "List appointments with date, doctor, department, status and search filters" })
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListAppointmentsQuery) {
    return this.appointments.list(user, {
      date: query.date,
      from: query.from,
      to: query.to,
      doctorId: query.doctorId,
      patientId: query.patientId,
      departmentId: query.departmentId,
      status: query.status,
      search: query.search?.trim() || undefined,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 25,
    });
  }

  @Get("overview")
  @RequirePermissions("appointments.view")
  @ApiOperation({ summary: "Appointment counters for the workspace header" })
  overview(@CurrentUser() user: AuthenticatedUser) {
    return this.appointments.overview(user);
  }

  @Get("options")
  @RequirePermissions("appointments.view")
  @ApiOperation({ summary: "Active doctors and departments for the booking form" })
  options(@CurrentUser() user: AuthenticatedUser) {
    return this.appointments.options(user);
  }

  @Get("available-slots")
  @RequirePermissions("appointments.view")
  @ApiOperation({ summary: "Free slots for one doctor and date, from the doctor's configured schedule" })
  availableSlots(@CurrentUser() user: AuthenticatedUser, @Query() query: AvailableSlotsQuery) {
    return this.appointments.availableSlots(user, query.doctorId, query.date);
  }

  @Get("calendar")
  @RequirePermissions("appointments.view")
  @ApiOperation({ summary: "Appointments in a date range (max 62 days) for the day, week and month views" })
  calendar(@CurrentUser() user: AuthenticatedUser, @Query() query: CalendarAppointmentsQuery) {
    return this.appointments.calendar(user, {
      from: query.from,
      to: query.to,
      doctorId: query.doctorId,
      departmentId: query.departmentId,
    });
  }

  @Get("schedules")
  @RequirePermissions("appointments.view")
  @ApiOperation({ summary: "Working hours and time off for one doctor" })
  getSchedules(@CurrentUser() user: AuthenticatedUser, @Query("doctorId") doctorId?: string) {
    return this.appointments.getSchedules(user, doctorId || undefined);
  }

  @Put("schedules/:doctorId")
  @RequirePermissions("appointments.manage_schedule")
  @ApiOperation({ summary: "Replace a doctor's weekly working blocks and breaks" })
  setSchedules(
    @CurrentUser() user: AuthenticatedUser,
    @Param("doctorId", new ParseUUIDPipe()) doctorId: string,
    @Body() dto: SetDoctorScheduleDto,
  ) {
    return this.appointments.setSchedules(user, doctorId, dto);
  }

  @Post("schedules/:doctorId/time-off")
  @RequirePermissions("appointments.manage_schedule")
  @ApiOperation({ summary: "Add a time-off exception for a doctor" })
  addTimeOff(
    @CurrentUser() user: AuthenticatedUser,
    @Param("doctorId", new ParseUUIDPipe()) doctorId: string,
    @Body() dto: CreateTimeOffDto,
  ) {
    return this.appointments.addTimeOff(user, doctorId, dto);
  }

  @Delete("time-off/:timeOffId")
  @RequirePermissions("appointments.manage_schedule")
  @ApiOperation({ summary: "Remove a time-off exception" })
  removeTimeOff(
    @CurrentUser() user: AuthenticatedUser,
    @Param("timeOffId", new ParseUUIDPipe()) timeOffId: string,
  ) {
    return this.appointments.removeTimeOff(user, timeOffId);
  }

  @Get("patients/:patientId")
  @RequirePermissions("appointments.view")
  @ApiOperation({ summary: "Appointment history for one patient" })
  patientHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param("patientId", new ParseUUIDPipe()) patientId: string,
  ) {
    return this.appointments.patientHistory(user, patientId);
  }

  @Get(":id")
  @RequirePermissions("appointments.view")
  @ApiOperation({ summary: "One appointment with patient, doctor, department, status log and audit events" })
  get(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.appointments.get(user, id);
  }

  @Post()
  @RequirePermissions("appointments.create")
  @ApiOperation({ summary: "Book an appointment after schedule and conflict checks" })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateAppointmentDto) {
    return this.appointments.create(user, dto);
  }

  @Patch(":id")
  @RequirePermissions("appointments.update")
  @ApiOperation({ summary: "Change appointment details; slot changes need appointments.reschedule" })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateAppointmentDto,
  ) {
    return this.appointments.update(user, id, dto);
  }

  @Post(":id/confirm")
  @RequirePermissions("appointments.confirm")
  @ApiOperation({ summary: "Confirm a requested, pending or rescheduled appointment" })
  confirm(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: StatusActionDto,
  ) {
    return this.appointments.confirm(user, id, dto.reason);
  }

  @Post(":id/reschedule")
  @RequirePermissions("appointments.reschedule")
  @ApiOperation({ summary: "Move an appointment to another date, time or doctor" })
  reschedule(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: RescheduleAppointmentDto,
  ) {
    return this.appointments.reschedule(user, id, dto);
  }

  @Patch(":id/status")
  @RequirePermissions("appointments.update")
  @ApiOperation({ summary: "Move an appointment along its status flow (checks the target-status permission)" })
  updateStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateAppointmentStatusDto,
  ) {
    return this.appointments.updateStatus(user, id, dto);
  }

  @Patch(":id/cancel")
  @RequirePermissions("appointments.cancel")
  @ApiOperation({ summary: "Cancel an appointment with an optional reason" })
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: CancelAppointmentDto,
  ) {
    return this.appointments.cancel(user, id, dto);
  }

  @Post(":id/check-in")
  @RequirePermissions("appointments.checkin")
  @ApiOperation({ summary: "Check a patient in for a confirmed appointment" })
  checkIn(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.appointments.checkIn(user, id);
  }

  @Post(":id/start")
  @RequirePermissions("appointments.update")
  @ApiOperation({ summary: "Start the consultation" })
  start(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: StatusActionDto,
  ) {
    void dto;
    return this.appointments.start(user, id);
  }

  @Post(":id/complete")
  @RequirePermissions("appointments.complete")
  @ApiOperation({ summary: "Complete an in-progress consultation" })
  complete(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: StatusActionDto,
  ) {
    return this.appointments.complete(user, id, dto.reason);
  }

  @Post(":id/no-show")
  @RequirePermissions("appointments.update")
  @ApiOperation({ summary: "Mark an appointment as no-show" })
  noShow(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: StatusActionDto,
  ) {
    return this.appointments.noShow(user, id, dto.reason);
  }
}
