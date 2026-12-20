import { z } from 'zod'

export const registerSchema = z.object({
  email: z.string()
    .trim()
    .email('Email không hợp lệ'),

  password: z.string()
    .min(8, 'Mật khẩu tối thiểu 8 ký tự')
    .max(50, 'Mật khẩu tối đa 50 ký tự')
    .regex(/[a-z]/, 'Mật khẩu phải có ít nhất một chữ cái thường')
    .regex(/[A-Z]/, 'Mật khẩu phải có ít nhất một chữ cái in hoa')
    .regex(/[0-9]/, 'Mật khẩu phải có ít nhất một số')
    .regex(/[^A-Za-z0-9]/, 'Mật khẩu phải có ít nhất một ký tự đặc biệt'),

  confirmPassword: z.string()
    .min(8, 'Xác nhận mật khẩu cần ít nhất 8 ký tự')
    .max(50, 'Xác nhận mật khẩu tối đa 50 ký tự')
    .regex(/[a-z]/, 'Xác nhận mật khẩu phải có ít nhất một chữ cái thường')
    .regex(/[A-Z]/, 'Xác nhận mật khẩu phải có ít nhất một chữ cái in hoa')
    .regex(/[0-9]/, 'Xác nhận mật khẩu phải có ít nhất một số')
    .regex(/[^A-Za-z0-9]/, 'Xác nhận mật khẩu phải có ít nhất một ký tự đặc biệt'),

  displayName: z.string()
    .trim()
    .min(2, 'Họ và tên phải có ít nhất 2 ký tự')
    .max(50, 'Tên hiển thị tối đa 50 ký tự')
    .regex(/^[A-Za-zÀ-Ỹà-ỹ]+(?: [A-Za-zÀ-Ỹà-ỹ]+)*$/, 'Tên hiển thị chỉ chứa chữ và khoảng trắng'),

  gender: z.preprocess(
    (value) => typeof value === 'string' ? value.trim().toUpperCase() : value,
    z.enum(['MALE', 'FEMALE', 'OTHER'], {
      errorMap: () => ({ message: 'Giới tính không hợp lệ' })
    })
  ).transform((value) => ({ MALE: 0, FEMALE: 1, OTHER: 2 }[value])),

  dateOfBirth: z.string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày sinh không hợp lệ')
    .transform((value) => new Date(value))
    .refine((date) => !Number.isNaN(date.getTime()), { message: 'Ngày sinh không hợp lệ' })
    .refine((date) => {
      const today = new Date()
      const birth = new Date(date)
      const age = today.getFullYear() - birth.getFullYear()
      const monthDiff = today.getMonth() - birth.getMonth()
      const dayDiff = today.getDate() - birth.getDate()
      return age > 13 || (age === 13 && (monthDiff > 0 || (monthDiff === 0 && dayDiff >= 0)))
    }, { message: 'Bạn phải từ 13 tuổi trở lên' }),
}).superRefine((data, ctx) => {
  if (data.password !== data.confirmPassword) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['confirmPassword'],
      message: 'Mật khẩu xác nhận không khớp',
    })
  }
})

export const loginSchema = z.object({
  email: z.string()
    .trim()
    .min(1, 'Vui lòng nhập email')
    .email('Email không hợp lệ'),

  password: z.string()
    .min(1, 'Vui lòng nhập mật khẩu')
})

export const updateProfileSchema = z.object({
  friendListVisibility: z.enum(['PUBLIC','PRIVATE','FRIENDS']).optional(),
  displayName: z.string().trim().min(2, 'Họ và tên phải có ít nhất 2 ký tự').max(50, 'Họ tên tối đa 50 ký tự').regex(/^[A-Za-zÀ-Ỹà-ỹ]+(?: [A-Za-zÀ-Ỹà-ỹ]+)*$/, 'Họ tên chỉ chứa chữ và khoảng trắng giữa các từ').optional(),
  bio: z.string().trim().max(500, 'Bio tối đa 500 ký tự').optional(),
  hometown: z.string().trim().max(150, 'Quê quán tối đa 150 ký tự').optional(),
  currentLocation: z.string().trim().max(150, 'Nơi ở hiện tại tối đa 150 ký tự').optional(),
  occupation: z.string().trim().max(100, 'Nghề nghiệp tối đa 100 ký tự').optional(),
  major: z.string().trim().max(100, 'Học vấn tối đa 100 ký tự').optional(),
  gender: z.number().int().min(0).max(2).nullable().optional(),
  dateOfBirth: z.string().datetime({ offset: true }).optional(),
}).refine(
  (data) => Object.keys(data).length > 0,
  { message: 'Cần ít nhất một field để cập nhật' }
)

export const updateUsernameSchema = z.object({
  username: z.string()
    .trim()
    .min(3, 'Username tối thiểu 3 ký tự')
    .max(30, 'Username tối đa 30 ký tự')
    .regex(/^[a-zA-Z0-9_.]+$/, 'Username chỉ chứa chữ, số, dấu chấm (.) và gạch dưới (_)'),
})
