'use client';

import { type FC, useState } from 'react';
import { useForm } from 'react-hook-form';
import Link from 'next/link';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { z } from 'zod';

import { useRegister } from '~/shared/api/auth';
import { sanitizeNextUrl } from '~/shared/lib/safe-redirect';
import { BrandMark } from '~/shared/ui/BrandMark';
import { Button } from '~/shared/ui/button';
import { Input } from '~/shared/ui/input';
import { Label } from '~/shared/ui/label';
import { InlineErrorBanner } from '~/shared/ui/state-card';

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Минимум 2 символа').max(60, 'Не длиннее 60 символов'),
  email: z.string().trim().email('Укажите корректный email'),
  password: z.string().min(8, 'Минимум 8 символов').max(128, 'Не длиннее 128 символов'),
});

type RegisterFormValues = z.infer<typeof registerSchema>;

type RegisterFormProps = {
  nextUrl?: string;
};

export const RegisterForm: FC<RegisterFormProps> = ({ nextUrl }) => {
  const registerMutation = useRegister();
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: '', email: '', password: '' },
  });

  const isAuthBusy = registerMutation.isPending || registerMutation.isSuccess;
  const targetAfterAuth = sanitizeNextUrl(nextUrl);
  const loginHref =
    targetAfterAuth !== '/groups' ? `/login?next=${encodeURIComponent(targetAfterAuth)}` : '/login';

  const handleFormSubmit = (values: RegisterFormValues) => {
    if (isAuthBusy) return;
    registerMutation.mutate(values);
  };

  const handleTogglePassword = () => setShowPassword((prev) => !prev);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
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

        <form noValidate onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="reg-name">Имя</Label>

            <Input
              id="reg-name"
              autoComplete="name"
              placeholder="Например, Саша"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'reg-name-error' : undefined}
              {...register('name')}
            />

            {errors.name ? (
              <p id="reg-name-error" role="alert" className="text-xs text-[#111111]">
                {errors.name.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-email">Email</Label>

            <Input
              id="reg-email"
              type="email"
              autoComplete="email"
              placeholder="sasha@example.com"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'reg-email-error' : undefined}
              {...register('email')}
            />

            {errors.email ? (
              <p id="reg-email-error" role="alert" className="text-xs text-[#111111]">
                {errors.email.message}
              </p>
            ) : null}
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
                aria-invalid={Boolean(errors.password)}
                aria-describedby="reg-password-hint"
                {...register('password')}
              />

              <button
                type="button"
                onClick={handleTogglePassword}
                aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded p-1 text-[#71717A] hover:text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <p
              id="reg-password-hint"
              role={errors.password ? 'alert' : undefined}
              className={errors.password ? 'text-xs text-[#111111]' : 'text-xs text-[#71717A]'}
            >
              {errors.password ? errors.password.message : 'Минимум 8 символов'}
            </p>
          </div>

          {registerMutation.error ? (
            <InlineErrorBanner
              message={registerMutation.error.message}
              onDismiss={() => registerMutation.reset()}
            />
          ) : null}

          <Button type="submit" className="w-full" disabled={isAuthBusy}>
            {isAuthBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {registerMutation.isSuccess
              ? 'Переходим...'
              : registerMutation.isPending
                ? 'Создаём аккаунт...'
                : 'Зарегистрироваться'}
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
    </main>
  );
};
