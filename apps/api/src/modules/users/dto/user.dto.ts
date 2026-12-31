import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";

const ROLE_SLUG = /^[a-z][a-z0-9_]*$/;

export class CreateUserDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  staffNumber?: string;

  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @Matches(ROLE_SLUG, { each: true, message: "each role must be a role slug" })
  roleSlugs!: string[];

  @IsOptional()
  @IsBoolean()
  mfaRequired?: boolean;

  /**
   * Optional first password. It is sent to Supabase Auth only and is never
   * stored, logged or audited by this API. Prefer leaving it empty so the
   * person receives an invitation and sets their own password.
   */
  @IsOptional()
  @IsString()
  @MinLength(12)
  @MaxLength(72)
  temporaryPassword?: string;
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  staffNumber?: string | null;

  @IsOptional()
  @IsUUID()
  departmentId?: string | null;

  @IsOptional()
  @IsBoolean()
  mfaRequired?: boolean;
}

export class SetUserRolesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @Matches(ROLE_SLUG, { each: true, message: "each role must be a role slug" })
  roleSlugs!: string[];
}
