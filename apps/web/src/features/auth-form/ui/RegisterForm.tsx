'use client';

import { type FC, useState } from 'react';
import { useForm } from 'react-hook-form';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff } from 'lucide-react';
import { z } from 'zod';

import { useRegister } from '~/shared/api/auth';
import { sanitizeNextUrl } from '~/shared/lib/safe-redirect';
import { BrandMark } from '~/shared/ui/BrandMark';
import { Button } from '~/shared/ui/button';
import { Input } from '~/shared/ui/input';
import { Label } from '~/shared/ui/label';

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Минимум 2 символа').max(60, 'Не длиннее 60 символов'),
  email: z.string().email('Укажите корректный email'),
  password: z.string().min(8, 'Минимум 8 символов').max(128),
});

type RegisterFormValues = z.infer<typeof registerSchema>;

type RegisterFormProps = {
  nextUrl?: string;
};

export const RegisterForm: FC<RegisterFormProps> = ({ nextUrl }) => {
  const router = useRouter();
  const registerMutation = useRegister();
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
  });

  const targetAfterAuth = sanitizeNextUrl(nextUrl);
  const loginHref =
    targetAfterAuth !== '/groups' ? `/login?next=${encodeURIComponent(targetAfterAuth)}` : '/login';

  const handleFormSubmit = (values: RegisterFormValues) => {
    registerMutation.mutate(values, {
      onSuccess: () => {
        router.push(targetAfterAuth);
      },
    });
  };

  const handleTogglePassword = () => setShowPassword((prev) => !prev);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="mb-6">
        <BrandMark />
      </div>

      <div className="w-full max-w-[420px] rounded-2xl border border-[#E4E4E7] bg-white p-7 sm:p-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-[#111111]">Создать аккаунт</h1>

          <p className="mt-1.5 text-sm text-[#71717A]">
            Приглашайте друзей по ссылке и делите расходы в один клик
          </p>
        </div>

        <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="reg-name">Имя</Label>

            <Input
              id="reg-name"
              autoComplete="name"
              placeholder="Например, Саша"
              {...register('name')}
            />

            {errors.name ? <p className="text-xs text-[#111111]">{errors.name.message}</p> : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-email">Email</Label>

            <Input
              id="reg-email"
              type="email"
              autoComplete="email"
              placeholder="sasha@example.com"
              {...register('email')}
            />

            {errors.email ? <p className="text-xs text-[#111111]">{errors.email.message}</p> : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-password">Пароль</Label>

            <div className="relative">
              <Input
                id="reg-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="••••••••"
                className="pr-10"
                {...register('password')}
              />

              <button
                type="button"
                onClick={handleTogglePassword}
                aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#71717A] hover:text-[#111111] cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <p className="text-xs text-[#71717A]">
              {errors.password ? errors.password.message : 'Минимум 8 символов'}
            </p>
          </div>

          {registerMutation.error ? (
            <div className="rounded-lg border border-[#111111] bg-[#F4F4F5] px-3 py-2 text-xs text-[#111111]">
              {registerMutation.error.message}
            </div>
          ) : null}

          <Button type="submit" className="w-full" disabled={registerMutation.isPending}>
            {registerMutation.isPending ? 'Создаём аккаунт...' : 'Зарегистрироваться'}
          </Button>
        </form>
      </div>

      <p className="mt-5 text-sm text-[#71717A]">
        Уже есть аккаунт?{' '}
        <Link
          href={loginHref}
          className="font-medium text-[#111111] underline-offset-4 hover:underline"
        >
          Войти
        </Link>
      </p>
    </div>
  );
};
