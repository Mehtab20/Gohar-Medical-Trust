import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import {
  AppointmentPriority,
  AppointmentSource,
  AppointmentStatus,
  AppointmentType,
} from "@prisma/client";

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class ListAppointmentsQuery {
  @IsOptional()
  @IsString()
  @Matches(DATE_PATTERN, { message: "date must use the YYYY-MM-DD form" })
  date?: string;

  @IsOptional()
  @IsString()
  @Matches(DATE_PATTERN, { message: "from must use the YYYY-MM-DD form" })
  from?: string;

  @IsOptional()
  @IsString()
  @Matches(DATE_PATTERN, { message: "to must use the YYYY-MM-DD form" })
  to?: string;

  @IsOptional()
  @IsUUID()
  doctorId?: string;

  @IsOptional()
  @IsUUID()
  patientId?: string;

  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @IsOptional()
  @IsEnum(AppointmentStatus)
  status?: AppointmentStatus;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

export class CalendarAppointmentsQuery {
  @IsString()
  @Matches(DATE_PATTERN, { message: "from must use the YYYY-MM-DD form" })
  from!: string;

  @IsString()
  @Matches(DATE_PATTERN, { message: "to must use the YYYY-MM-DD form" })
  to!: string;

  @IsOptional()
  @IsUUID()
  doctorId?: string;

  @IsOptional()
  @IsUUID()
  departmentId?: string;
}

export class AvailableSlotsQuery {
  @IsUUID()
  doctorId!: string;

  @IsString()
  @Matches(DATE_PATTERN, { message: "date must use the YYYY-MM-DD form" })
  date!: string;
}

export class CreateAppointmentDto {
  @IsUUID()
  patientId!: string;

  @IsUUID()
  doctorId!: string;

  @IsUUID()
  departmentId!: string;

  @IsOptional()
  @IsEnum(AppointmentType)
  appointmentType?: AppointmentType;

  @IsString()
  @Matches(DATE_PATTERN, { message: "scheduledDate must use the YYYY-MM-DD form" })
  scheduledDate!: string;

  @IsString()
  @Matches(TIME_PATTERN, { message: "startTime must use the HH:MM 24-hour form" })
  startTime!: string;

  @IsOptional()
  @IsString()
  @Matches(TIME_PATTERN, { message: "endTime must use the HH:MM 24-hour form" })
  endTime?: string;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(480)
  duration?: number;

  @IsOptional()
  @IsEnum(AppointmentPriority)
  priority?: AppointmentPriority;

  @IsOptional()
  @IsEnum(AppointmentSource)
  bookingSource?: AppointmentSource;

  @IsString()
  @MinLength(2)
  @MaxLength(500)
  reason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class UpdateAppointmentDto {
  @IsOptional()
  @IsUUID()
  doctorId?: string;

  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @IsOptional()
  @IsEnum(AppointmentType)
  appointmentType?: AppointmentType;

  @IsOptional()
  @IsString()
  @Matches(DATE_PATTERN, { message: "scheduledDate must use the YYYY-MM-DD form" })
  scheduledDate?: string;

  @IsOptional()
  @IsString()
  @Matches(TIME_PATTERN, { message: "startTime must use the HH:MM 24-hour form" })
  startTime?: string;

  @IsOptional()
  @IsString()
  @Matches(TIME_PATTERN, { message: "endTime must use the HH:MM 24-hour form" })
  endTime?: string;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(480)
  duration?: number;

  @IsOptional()
  @IsEnum(AppointmentPriority)
  priority?: AppointmentPriority;

  @IsOptional()
  @IsEnum(AppointmentSource)
  bookingSource?: AppointmentSource;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  reason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class RescheduleAppointmentDto {
  @IsOptional()
  @IsUUID()
  doctorId?: string;

  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @IsOptional()
  @IsString()
  @Matches(DATE_PATTERN, { message: "scheduledDate must use the YYYY-MM-DD form" })
  scheduledDate?: string;

  @IsOptional()
  @IsString()
  @Matches(TIME_PATTERN, { message: "startTime must use the HH:MM 24-hour form" })
  startTime?: string;

  @IsOptional()
  @IsString()
  @Matches(TIME_PATTERN, { message: "endTime must use the HH:MM 24-hour form" })
  endTime?: string;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(480)
  duration?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class UpdateAppointmentStatusDto {
  @IsEnum(AppointmentStatus)
  status!: AppointmentStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class CancelAppointmentDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class StatusActionDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ScheduleBreakDto {
  @IsString()
  @Matches(TIME_PATTERN, { message: "startTime must use the HH:MM 24-hour form" })
  startTime!: string;

  @IsString()
  @Matches(TIME_PATTERN, { message: "endTime must use the HH:MM 24-hour form" })
  endTime!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;
}

export class ScheduleBlockDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek!: number;

  @IsString()
  @Matches(TIME_PATTERN, { message: "startTime must use the HH:MM 24-hour form" })
  startTime!: string;

  @IsString()
  @Matches(TIME_PATTERN, { message: "endTime must use the HH:MM 24-hour form" })
  endTime!: string;

  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(240)
  slotMinutes!: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ScheduleBreakDto)
  breaks?: ScheduleBreakDto[];
}

export class SetDoctorScheduleDto {
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => ScheduleBlockDto)
  blocks!: ScheduleBlockDto[];
}

export class CreateTimeOffDto {
  @IsString()
  @Matches(DATE_PATTERN, { message: "date must use the YYYY-MM-DD form" })
  date!: string;

  @IsOptional()
  @IsString()
  @Matches(TIME_PATTERN, { message: "startTime must use the HH:MM 24-hour form" })
  startTime?: string;

  @IsOptional()
  @IsString()
  @Matches(TIME_PATTERN, { message: "endTime must use the HH:MM 24-hour form" })
  endTime?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}
