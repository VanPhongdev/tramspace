import z from "zod";

export const createPostSchema = z.object({
    content: z
        .string()
        .trim()
        .max(2000, "Nội dung tối đa 2000 ký tự")
        .optional(),

    visibility: z
        .enum(["PUBLIC", "PRIVATE", "FRIENDS"])
        .optional()
        .default("FRIENDS"),

    media: z
        .array(
            z.object({
                imageUrl: z.string().url("URL ảnh không hợp lệ"),
                cloudinaryPublicId: z.string().optional()
            })
        )
        .max(10, "Tối đa 10 hình ảnh")
        .optional()
});

export const updatePostSchema = z.object({
    content: z
        .string()
        .trim()
        .max(2000, "Nội dung tối đa 2000 ký tự")
        .optional(),

    visibility: z
        .enum(["PUBLIC", "PRIVATE", "FRIENDS"])
        .optional(),

    media: z
        .array(
            z.object({
                imageUrl: z.string().url("URL ảnh không hợp lệ"),
                cloudinaryPublicId: z.string().optional()
            })
        )
        .max(10, "Tối đa 10 hình ảnh")
        .optional()
}).refine(
    (data) => Object.keys(data).length > 0,
    { message: 'Cần ít nhất một trường để cập nhật' }
);