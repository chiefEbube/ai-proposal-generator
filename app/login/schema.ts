import { z } from "zod";

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, { error: "Enter your email address." })
    .pipe(z.email({ error: "Enter a valid email address." })),
  password: z
    .string()
    .min(1, { error: "Enter your password." })
    .max(200, { error: "That password is too long." }),
});

export type LoginState = {
  email?: string;
  fieldErrors?: { email?: string; password?: string };
  formError?: string;
};
