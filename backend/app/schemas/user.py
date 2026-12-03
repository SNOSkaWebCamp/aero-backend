import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class RoleRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    role_id: int
    role_name: str


class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    name: str = Field(min_length=1, max_length=255)


class UserRegister(UserCreate):
    role: Literal["renter", "owner"]


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    name: str
    role: RoleRead
    created_at: datetime


class AuthChallengeRead(BaseModel):
    challenge_id: uuid.UUID
    email: EmailStr
    expires_at: datetime
    resend_at: datetime


class AuthChallengeRequest(BaseModel):
    challenge_id: uuid.UUID


class AuthVerify(AuthChallengeRequest):
    code: str = Field(pattern=r"^[0-9]{6}$")
