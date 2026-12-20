export const MAX_IMAGES = 10
export function acceptFiles(files, count = 0) {
  if (files.length + count > MAX_IMAGES) return 'Tối đa 10 ảnh.|Up to 10 images.'
  if (
    Array.from(files).some(
      (f) => !['image/png', 'image/webp', 'image/jpeg'].includes(f.type) || !f.size || f.size > 8388608,
    )
  )
    return 'Chỉ nhận JPEG, PNG hoặc WebP tối đa 8 MiB.|JPEG, PNG or WebP up to 8 MiB only.'
}
export const passwordHint = 'Mật khẩu 12–64 ký tự, tối đa 72 byte.|Use 12–64 characters, up to 72 bytes.'
export function validPassword(s) {
  return [...s].length >= 12 && [...s].length <= 64 && new TextEncoder().encode(s).length <= 72
}
export async function register(form, api) {
  const { fullName, email, password, confirmPassword, dob, gender, terms } = form
  let errors = {}
  if (!validPassword(password)) errors.password = passwordHint
  if (password !== confirmPassword) errors.confirmPassword = 'Mật khẩu không khớp.|Passwords do not match.'
  if (!terms) errors.terms = 'Vui lòng xác nhận.|Please confirm.'
  if (Object.keys(errors).length) return { errors }
  try {
    return await api.register({
      name: fullName.trim(),
      email: email.trim(),
      password,
      dateOfBirth: dob,
      gender,
    })
  } catch (e) {
    const fields = e.response?.data?.errors
    if (!fields || !Object.keys(fields).length) throw e
    for (const [k, v] of Object.entries(fields))
      errors[{ name: 'fullName', dateOfBirth: 'dob' }[k] || k] = v[0]
    return { errors }
  }
}
