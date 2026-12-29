'use client';

import { type FC, useState } from 'react';
import { useForm } from 'react-hook-form';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff } from 'lucide-react';
import { z } from 'zod';

import { useDemoLogin, useLogin } from '~/shared/api/auth';
import { sanitizeNextUrl } from '~/shared/lib/safe-redirect';
import { BrandMark } from '~/shared/ui/BrandMark';
import { Button } from '~/shared/ui/button';
import { Input } from '~/shared/ui/input';
import { Label } from '~/shared/ui/label';
import { Separator } from '~/shared/ui/separator';

const loginSchema = z.object({
  email: z.string().email('Укажите корректный email'),
  password: z.string().min(1, 'Введите пароль'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

type LoginFormProps = {
  nextUrl?: string;
};

export const LoginForm: FC<LoginFormProps> = ({ nextUrl }) => {
  const router = useRouter();
  const loginMutation = useLogin();
  const demoMutation = useDemoLogin();
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
  });

  const targetAfterAuth = sanitizeNextUrl(nextUrl);
  const serverError = loginMutation.error?.message ?? demoMutation.error?.message ?? null;

  const handleFormSubmit = (values: LoginFormValues) => {
    loginMutation.mutate(values, {
      onSuccess: () => {
        router.push(targetAfterAuth);
      },
    });
  };

  const handleDemoClick = () => {
    demoMutation.mutate('sasha', {
      onSuccess: () => {
        router.push(targetAfterAuth);
      },
    });
  };

  const handleTogglePassword = () => setShowPassword((prev) => !prev);

  const registerHref =
    targetAfterAuth !== '/groups'
      ? `/register?next=${encodeURIComponent(targetAfterAuth)}`
      : '/register';

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="mb-6">
        <BrandMark />
      </div>

      <div className="w-full max-w-[420px] rounded-2xl border border-[#E4E4E7] bg-white p-7 sm:p-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-[#111111]">Вход в Kvit</h1>

          <p className="mt-1.5 text-sm text-[#71717A]">Учёт общих расходов без лишних расчётов</p>
        </div>

        <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="login-email">Email</Label>

            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'login-email-error' : undefined}
              {...register('email')}
            />

            {errors.email ? (
              <p id="login-email-error" className="text-xs text-[#111111]">
                {errors.email.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="login-password">Пароль</Label>

            <div className="relative">
              <Input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="••••••••"
                className="pr-10"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'login-password-error' : undefined}
                {...register('password')}
              />

              <button
                type="button"
                onClick={handleTogglePassword}
                aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-[#71717A] hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {errors.password ? (
              <p id="login-password-error" className="text-xs text-[#111111]">
                {errors.password.message}
              </p>
            ) : null}
          </div>

          {serverError ? (
            <div
              role="alert"
              className="rounded-lg border border-[#111111] bg-[#F4F4F5] px-3 py-2 text-xs text-[#111111]"
            >
              {serverError}
            </div>
          ) : null}

          <Button type="submit" className="w-full" disabled={loginMutation.isPending}>
            {loginMutation.isPending ? 'Входим...' : 'Войти'}
          </Button>
        </form>

        <div className="my-5 flex items-center gap-3">
          <Separator className="flex-1" />

          <span className="text-xs text-[#71717A]">или</span>

          <Separator className="flex-1" />
        </div>

        <div className="rounded-xl border border-[#E4E4E7] bg-[#F4F4F5]/70 p-4">
          <p className="text-sm font-semibold text-[#111111]">Посмотреть демо-поездку</p>

          <p className="mt-1 text-xs leading-relaxed text-[#71717A]">
            Готовая группа «Поездка в Минск» — Саша, Петя и Дима
          </p>

          <Button
            type="button"
            variant="outline"
            className="mt-3 w-full bg-white hover:bg-[#FAFAFA]"
            onClick={handleDemoClick}
            disabled={demoMutation.isPending}
          >
            {demoMutation.isPending ? 'Открываем демо...' : 'Войти как Саша (демо)'}
          </Button>
        </div>
      </div>

      <p className="mt-5 text-sm text-[#71717A]">
        Нет аккаунта?{' '}
        <Link
          href={registerHref}
          className="font-medium text-[#111111] underline-offset-4 hover:underline"
        >
          Зарегистрироваться
        </Link>
      </p>
    </main>
  );
};
