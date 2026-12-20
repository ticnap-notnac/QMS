import { useState, useEffect } from 'react'
import { supabase } from '@/utils/supabase'
import { logAction } from '@/services/logService'
import { fetchMyProfile, updateMyProfile } from '@/services/userService'
import useDirtyState from '../common/useDirtyState'

export function useSettingsPageLogic({ authUserId, onProfileUpdate } = {}) {
  const profileState = useDirtyState({
    first_name: '',
    last_name: '',
    user_name: '',
    email: '',
    contact_number: '',
  })
  
  const userProfile = profileState.data
  const setUserProfile = profileState.setData

  const [activeSection, setActiveSection] = useState('Profile & Account')
  const [loading, setLoading] = useState(true)
  const [toast, setToast] = useState(null)
  const [authId, setAuthId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [passwords, setPasswords] = useState({ current: '', new: '', confirm: '' })

  useEffect(() => {
    const fetchUserProfile = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        const currentAuthId = authUserId || user?.id

        if (currentAuthId) {
          setAuthId(currentAuthId)
          const data = await fetchMyProfile()

          if (data) {
            profileState.setSavedData({
              first_name: data.first_name || '',
              last_name: data.last_name || '',
              user_name: data.user_name || '',
              email: data.email || user?.email || '',
              contact_number: data.contact_number || '',
            })
          } else {
            profileState.setSavedData({
              first_name: '',
              last_name: '',
              user_name: '',
              email: user?.email || '',
              contact_number: '',
            })
          }
        }
      } catch (err) {
        setToast({ message: 'We could not load your user profile. Please refresh the page.', type: 'error' })
        console.error('Error fetching user profile:', err)
      } finally {
        setLoading(false)
      }
    }

    fetchUserProfile()
  }, [authUserId])

  const hasPasswordChanges = Boolean(passwords.current || passwords.new || passwords.confirm)
  const isDirty = profileState.isDirty || hasPasswordChanges

  const handleUpdateChanges = async () => {
    setSaving(true)
    try {
      // 1. Validate ALL fields up front before persisting anything
      if (
        (userProfile.first_name && /\d/.test(userProfile.first_name)) ||
        (userProfile.last_name && /\d/.test(userProfile.last_name))
      ) {
        throw new Error('Names cannot contain numbers.')
      }

      if (hasPasswordChanges) {
        if (!passwords.current) throw new Error('Please enter your current password.')
        if (!passwords.new) throw new Error('Please enter a new password.')
        if (passwords.new !== passwords.confirm) throw new Error('New passwords do not match.')
        if (passwords.new.length < 6) throw new Error('Password must be at least 6 characters.')
      }

      // 2. Verify current password before modifying anything if password change is requested
      if (hasPasswordChanges) {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: userProfile.email,
          password: passwords.current,
        })
        if (signInError) throw new Error('Current password is incorrect.')
      }

      // 3. Persist profile changes if modified
      const profileWasDirty = profileState.isDirty
      if (profileWasDirty) {
        await updateMyProfile({
          first_name: userProfile.first_name,
          last_name: userProfile.last_name,
          user_name: userProfile.user_name,
          contact_number: userProfile.contact_number,
        })

        const updatedFullName = `${userProfile.first_name || ''} ${userProfile.last_name || ''}`.trim()
        await logAction({
          level: 'audit',
          source: 'settings',
          userAuthId: authId,
          action: 'profile_update',
          details: {
            first_name: userProfile.first_name,
            last_name: userProfile.last_name,
            user_name: userProfile.user_name,
            display_name: updatedFullName || null,
          },
        })
      }

      // 4. Persist password update if requested
      if (hasPasswordChanges) {
        const { error: passwordError } = await supabase.auth.updateUser({ password: passwords.new })
        if (passwordError) throw new Error('We could not update your password. Please try again.')

        await logAction({
          level: 'audit',
          source: 'settings',
          userAuthId: authId,
          action: 'password_update',
          details: { event: 'password_changed' },
        })

        setPasswords({ current: '', new: '', confirm: '' })
      }

      if (profileWasDirty) {
        if (onProfileUpdate) await onProfileUpdate()
        profileState.setSavedData(userProfile)
      }

      const successMessage = profileWasDirty && hasPasswordChanges
        ? 'Your profile and password have been updated successfully!'
        : hasPasswordChanges
          ? 'Your password has been updated successfully!'
          : 'Your profile has been updated successfully!'
      setToast({ message: successMessage, type: 'success' })
    } catch (err) {
      setToast({ message: err.message, type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  const handleCancel = () => {
    if (isDirty) {
      profileState.setShowConfirmModal(true)
    }
  }

  const confirmRevert = () => {
    profileState.confirmRevert()
    setPasswords({ current: '', new: '', confirm: '' })
  }

  return {
    userProfile,
    setUserProfile,
    activeSection,
    setActiveSection,
    loading,
    toast,
    setToast,
    saving,
    passwords,
    setPasswords,
    handleUpdateChanges,
    isDirty,
    showConfirmModal: profileState.showConfirmModal,
    setShowConfirmModal: profileState.setShowConfirmModal,
    handleCancel,
    confirmRevert,
  }
}

export default useSettingsPageLogic
