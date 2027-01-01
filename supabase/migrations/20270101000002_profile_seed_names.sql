-- Replace the generic names used by the seeded admin and salesperson.
-- Keep existing custom profile and proposal names unchanged.
with renamed_profiles as (
  update public.profiles
  set full_name = case role
    when 'admin' then 'Jane Doe'
    when 'salesperson' then 'John Doe'
  end
  where (role = 'admin' and full_name = 'Admin')
     or (role = 'salesperson' and full_name = 'Sales')
  returning id, role, full_name
)
update public.proposals as proposals
set salesperson_name = renamed_profiles.full_name
from renamed_profiles
where proposals.owner_id = renamed_profiles.id
  and proposals.salesperson_name = case renamed_profiles.role
    when 'admin' then 'Admin'
    when 'salesperson' then 'Sales'
  end;
