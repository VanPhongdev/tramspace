import { useEffect, useMemo, useState } from 'react'
import api from '../../lib/api'

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,30}$/

const socials = ['facebook', 'instagram', 'linkedin', 'github']
const socialLink = (url, site) => {
  try {
    return new URL(url).hostname.split('.').includes(site)
  } catch {
    return false
  }
}
const buildInitialForm = (user) => ({
  displayName: user?.displayName || '',
  bio: user?.bio || '',
  username: user?.username || '',
  gender: user?.gender != null ? user.gender : '',
  birthdate: user?.dateOfBirth ? user.dateOfBirth.slice(0, 10) : '',
  hometown: user?.hometown || '',
  currentLocation: user?.currentLocation || '',
  occupation: user?.occupation || '',
  major: user?.major || '',
  facebookUrl: user?.links?.find((url) => socialLink(url, 'facebook')) || '',
  instagramUrl: user?.links?.find((url) => socialLink(url, 'instagram')) || '',
  linkedinUrl: user?.links?.find((url) => socialLink(url, 'linkedin')) || '',
  githubUrl: user?.links?.find((url) => socialLink(url, 'github')) || '',
  isPublic: user?.isPublic ?? true,
  allowMessagesFromStrangers: user?.allowMessagesFromStrangers ?? false,
  darkMode: user?.darkMode ?? false,
  pushNotifications: user?.pushNotifications ?? true,
})

/**
 * useEditProfileForm — quản lý state, validate và logic save
 * cho toàn bộ form chỉnh sửa hồ sơ (4 tab).
 */
export function useEditProfileForm(currentUser, isOpen, onUpdated, onClose) {
  const [form, setForm] = useState({})
  const [avatarFile, setAvatarFile] = useState(null)
  const [coverFile, setCoverFile] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [usernameError, setUsernameError] = useState(null)

  /* Sync form mỗi khi mở modal */
  useEffect(() => {
    if (isOpen && currentUser) {
      setForm(buildInitialForm(currentUser))
      setAvatarFile(null)
      setCoverFile(null)
      setError(null)
      setUsernameError(null)
    }
  }, [isOpen, currentUser])

  const updateField = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }))
    if (field === 'username') setUsernameError(null)
  }

  /* Cooldown đổi username — giữ nguyên logic gốc */
  const cooldownInfo = useMemo(() => {
    if (!currentUser?.usernameUpdatedAt) return null
    const updated = new Date(currentUser.usernameUpdatedAt)
    const nextAllowed = new Date(updated)
    nextAllowed.setDate(nextAllowed.getDate() + 30)
    const now = new Date()
    if (now < nextAllowed) {
      return `Có thể đổi username lại vào ${nextAllowed.toLocaleDateString('vi-VN')}`
    }
    return null
  }, [currentUser?.usernameUpdatedAt])

  const isUsernameChanged = (form.username || '').trim() !== (currentUser?.username || '')
  const isUsernameOnCooldown = !!cooldownInfo && isUsernameChanged

  /* isDirty: so sánh form hiện tại với data gốc + có avatar mới không */
  const isDirty = useMemo(() => {
    if (avatarFile || coverFile) return true
    if (!currentUser) return false
    const original = buildInitialForm(currentUser)
    return JSON.stringify(form) !== JSON.stringify(original)
  }, [form, avatarFile, coverFile, currentUser])

  const handleSave = async () => {
    if (saving) return

    // Validate format username trước khi gọi API
    if (isUsernameChanged && form.username?.trim() && !USERNAME_REGEX.test(form.username.trim())) {
      setUsernameError('Username chỉ chứa chữ, số, và gạch dưới (_)')
      return
    }

    setSaving(true)
    setError(null)
    setUsernameError(null)

    try {
      let updatedUser = currentUser

      // 1. Username trước — dễ fail nhất (cooldown / trùng tên)
      const original = buildInitialForm(currentUser)
      const profilePayload = {}
      if (socials.some((site) => form[site + 'Url'] !== original[site + 'Url'])) {
        const links = (currentUser.links || []).filter(
          (link) => !socials.some((site) => original[site + 'Url'] === link),
        )
        for (const site of socials) {
          const url = form[site + 'Url']?.trim()
          if (url) links.push(url)
        }
        profilePayload.links = links
      }
      if (isUsernameChanged) profilePayload.username = form.username.trim()
      if (avatarFile) profilePayload.avatarAssetId = (await api.upload([avatarFile], 'AVATAR'))[0]
      if (coverFile) profilePayload.coverAssetId = (await api.upload([coverFile], 'COVER'))[0]

      // String fields: chỉ gửi nếu thay đổi so với ban đầu
      const stringFields = ['displayName', 'bio', 'hometown', 'currentLocation', 'occupation', 'major']
      for (const field of stringFields) {
        const trimmed = (form[field] ?? '').trim()
        const originalTrimmed = (original[field] ?? '').trim()
        if (trimmed !== originalTrimmed) {
          // displayName không được rỗng (min:1 ở backend)
          if (field === 'displayName' && !trimmed) continue
          profilePayload[field] = trimmed
        }
      }

      // Gender: chỉ gửi nếu thay đổi so với ban đầu
      // Gửi null để xóa giới tính, gửi số (0/1/2) khi chọn
      if (form.gender !== original.gender) {
        profilePayload.gender = form.gender === '' || form.gender == null ? null : Number(form.gender)
      }

      // Birthdate
      if (form.birthdate !== original.birthdate && form.birthdate) {
        profilePayload.dateOfBirth = form.birthdate
      }

      // Bỏ qua nếu không có gì thay đổi trong profile
      if (Object.keys(profilePayload).length > 0) {
        updatedUser = await api.updateProfile({ ...profilePayload, version: currentUser.version })
      }

      onUpdated?.(updatedUser)
      onClose?.()
    } catch (err) {
      const msg = err?.response?.data?.message || err?.response?.data?.error || 'Không thể lưu thông tin'
      setError(msg)
    } finally {
      setSaving(false)
    }
  }

  return {
    form,
    updateField,
    avatarFile,
    setAvatarFile,
    coverFile,
    setCoverFile,
    saving,
    error,
    usernameError,
    cooldownInfo,
    isUsernameOnCooldown,
    isDirty,
    handleSave,
  }
}
