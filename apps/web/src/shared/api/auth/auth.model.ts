export type UserDto = {
  id: string;
  email: string;
  name: string;
};

export type AuthResponse = {
  user: UserDto;
};

export type RegisterPayload = {
  name: string;
  email: string;
  password: string;
};

export type LoginPayload = {
  email: string;
  password: string;
};
