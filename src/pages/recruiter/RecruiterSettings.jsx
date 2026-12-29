import { useState, useEffect } from 'react'
import { Building2, Globe, Mail, MapPin, ShieldCheck, User } from 'lucide-react'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  Input,
  PageHeader,
  Skeleton,
  Textarea,
} from '../../components/ui'
import { DeleteAccountSection } from '../../components/settings/DeleteAccountSection'
import { ActiveSessionsSection } from '../../components/settings/ActiveSessionsSection'
import { useAuth } from '../../hooks/useAuth'
import { recruiterService } from '../../services/recruiterService'

export function RecruiterSettings() {
  const { user } = useAuth()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [savedSuccess, setSavedSuccess] = useState(false)
  const [error, setError] = useState(null)

  const [formData, setFormData] = useState({
    companyName: user?.companyName || '',
    leadRecruiter: user?.fullName || '',
    workEmail: user?.email || '',
    website: '',
    headquarters: '',
    industry: 'Technology',
    companySize: '',
    description: '',
    isVerified: Boolean(user?.isVerified),
  })

  useEffect(() => {
    let ignore = false

    recruiterService
      .getProfile()
      .then((data) => {
        if (!ignore && data) {
          setFormData({
            companyName: data.companyName || user?.companyName || '',
            leadRecruiter: data.leadRecruiter || user?.fullName || '',
            workEmail: data.workEmail || user?.email || '',
            website: data.website || '',
            headquarters: data.headquarters || '',
            industry: data.industry || 'Technology',
            companySize: data.companySize || '',
            description: data.description || '',
            isVerified: Boolean(data.isVerified),
          })
        }
      })
      .catch((err) => {
        if (!ignore) {
          setError(err.message || 'Unable to load recruiter account settings.')
        }
      })
      .finally(() => {
        if (!ignore) setLoading(false)
      })

    return () => {
      ignore = true
    }
  }, [user])

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setSavedSuccess(false)

    try {
      const updated = await recruiterService.updateProfile({
        companyName: formData.companyName,
        leadRecruiter: formData.leadRecruiter,
        workEmail: formData.workEmail,
        website: formData.website,
        headquarters: formData.headquarters,
        industry: formData.industry,
        companySize: formData.companySize,
        description: formData.description,
      })
      if (updated) {
        setFormData((prev) => ({
          ...prev,
          companyName: updated.companyName ?? prev.companyName,
          leadRecruiter: updated.leadRecruiter ?? prev.leadRecruiter,
          workEmail: updated.workEmail ?? prev.workEmail,
          website: updated.website ?? prev.website,
          headquarters: updated.headquarters ?? prev.headquarters,
          industry: updated.industry ?? prev.industry,
          companySize: updated.companySize ?? prev.companySize,
          description: updated.description ?? prev.description,
        }))
      }
      setSavedSuccess(true)
      setTimeout(() => setSavedSuccess(false), 4000)
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Unable to save recruiter settings.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6 max-w-4xl pb-8">
      <PageHeader
        title="Recruiter settings"
        subtitle="Manage your hiring workspace identity, organization contact details, and account security."
      />

      {savedSuccess && (
        <Alert variant="success" title="Settings Saved">
          Your recruiter account and organization settings have been persisted.
        </Alert>
      )}

      {error && (
        <Alert variant="danger" title="Could not update settings">
          {error}
        </Alert>
      )}

      {loading ? (
        <Card className="p-6 space-y-4">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </Card>
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          {/* Recruiter Account Information */}
          <Card>
            <CardHeader
              title="Recruiter Account & Contact"
              subtitle="Primary hiring contact shown on interview invites and candidate communications"
              action={
                <Badge variant={formData.isVerified ? 'success' : 'secondary'}>
                  <ShieldCheck className="w-3 h-3 mr-1" />
                  {formData.isVerified ? 'Verified Employer' : 'Pending Verification'}
                </Badge>
              }
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <Input
                label="Lead Recruiter Name"
                leftIcon={User}
                value={formData.leadRecruiter}
                onChange={(e) => handleChange('leadRecruiter', e.target.value)}
                placeholder="Your full name"
                required
              />
              <Input
                label="Work Email"
                type="email"
                leftIcon={Mail}
                value={formData.workEmail}
                onChange={(e) => handleChange('workEmail', e.target.value)}
                placeholder="recruiter@company.com"
                required
              />
            </div>
          </Card>

          {/* Organization Information */}
          <Card>
            <CardHeader
              title="Organization Information"
              subtitle="Displayed across your active job listings and candidate workspace"
            />
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Company Name"
                  leftIcon={Building2}
                  value={formData.companyName}
                  onChange={(e) => handleChange('companyName', e.target.value)}
                  placeholder="Acme Technologies"
                  required
                />
                <Input
                  label="Website"
                  leftIcon={Globe}
                  value={formData.website}
                  onChange={(e) => handleChange('website', e.target.value)}
                  placeholder="https://company.com"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input
                  label="Headquarters"
                  leftIcon={MapPin}
                  value={formData.headquarters}
                  onChange={(e) => handleChange('headquarters', e.target.value)}
                  placeholder="Bengaluru, India"
                />
                <Input
                  label="Industry"
                  value={formData.industry}
                  onChange={(e) => handleChange('industry', e.target.value)}
                  placeholder="Software Development"
                />
                <Input
                  label="Company Size"
                  value={formData.companySize}
                  onChange={(e) => handleChange('companySize', e.target.value)}
                  placeholder="51–200 employees"
                />
              </div>
              <Textarea
                label="Company Overview"
                rows={3}
                value={formData.description}
                onChange={(e) => handleChange('description', e.target.value)}
                placeholder="Brief overview of your team, mission, and hiring culture."
              />
            </div>
          </Card>

          {/* Transparent status for upcoming security/automation settings */}
          <Alert variant="info" title="Additional Workspace Controls">
            Password updates, active session management, and automated candidate email preferences are scheduled for upcoming platform releases and will appear here once enabled on the server.
          </Alert>

          <div className="flex justify-end gap-3">
            <Button variant="primary" type="submit" isLoading={saving}>
              Save Recruiter Settings
            </Button>
          </div>
        </form>
      )}

      {/* Active Sessions Management */}
      <ActiveSessionsSection />

      {/* Permanent Account Deletion Section */}
      <DeleteAccountSection />
    </div>
  )
}
