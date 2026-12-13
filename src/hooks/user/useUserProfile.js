import { useState, useEffect } from 'react';
import { supabase } from '@/utils/supabase';
import { fetchMyProfile } from '@/services/userService';
import { sanitizeErrorMessage } from '@/utils/friendlyError';

export const useUserProfile = (authUserId) => {
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let isMounted = true;

    const fetchUserProfile = async () => {
      try {
        setLoading(true);
        let currentAuthId = authUserId;
        let sessionEmail = null;

        if (!currentAuthId) {
          const { data: { session } } = await supabase.auth.getSession();
          currentAuthId = session?.user?.id || null;
          sessionEmail = session?.user?.email || null;
        }

        if (!currentAuthId) return;

        const data = await fetchMyProfile();

        const [deptName, posName, rName, sName] = await Promise.all([
          data?.departments?.department_name
            ? Promise.resolve(data.departments.department_name)
            : data?.department_id
              ? supabase.from('departments').select('department_name').eq('id', data.department_id).maybeSingle().then(r => r.data?.department_name || null)
              : Promise.resolve(null),
          data?.positions?.position_name
            ? Promise.resolve(data.positions.position_name)
            : data?.position_id
              ? supabase.from('positions').select('position_name').eq('id', data.position_id).maybeSingle().then(r => r.data?.position_name || null)
              : Promise.resolve(null),
          data?.roles?.role_name
            ? Promise.resolve(data.roles.role_name)
            : data?.role_id
              ? supabase.from('roles').select('role_name').eq('id', data.role_id).maybeSingle().then(r => r.data?.role_name || null)
              : Promise.resolve(null),
          data?.sites?.site_name
            ? Promise.resolve(data.sites.site_name)
            : data?.site_id
              ? supabase.from('sites').select('site_name').eq('id', data.site_id).maybeSingle().then(r => r.data?.site_name || null)
              : Promise.resolve(null),
        ]);

        if (isMounted) {
          setUserProfile({
            ...data,
            email: data?.email || sessionEmail,
            department_name: deptName,
            position_name: posName,
            role_name: rName,
            site_name: sName,
          });
        }
      } catch (err) {
        if (isMounted) setError(sanitizeErrorMessage(err, 'We could not load your profile right now. Please refresh and try again.'));
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchUserProfile();

    return () => {
      isMounted = false;
    };
  }, [authUserId]);

  return { userProfile, loading, error };
};