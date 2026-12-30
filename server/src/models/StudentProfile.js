import mongoose from 'mongoose'

const educationSchema = new mongoose.Schema(
  {
    institution: String,
    degree: String,
    fieldOfStudy: String,
    startYear: String,
    endYear: String,
    grade: String,
  },
  { _id: false }
)

const experienceSchema = new mongoose.Schema(
  {
    title: String,
    company: String,
    location: String,
    startDate: String,
    endDate: String,
    current: Boolean,
    description: String,
  },
  { _id: false }
)

const projectSchema = new mongoose.Schema(
  {
    title: String,
    description: String,
    technologies: [String],
    link: String,
    githubUrl: String,
  },
  { _id: false }
)

const certificationSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: 200 },
    issuer: { type: String, trim: true, maxlength: 200, default: '' },
    issueDate: { type: String, trim: true, maxlength: 50, default: '' },
    credentialUrl: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { _id: false }
)

const resumeSchema = new mongoose.Schema(
  {
    id: String,
    name: String,
    size: String,
    url: String,
    publicId: String,
    uploadedAt: String,
    isDefault: Boolean,
  },
  { _id: false }
)

const normalizedSkillSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true },
    skillId: { type: String, default: null },
    slug: { type: String, default: null },
    rawName: { type: String, trim: true, maxlength: 100, default: '' },
    canonicalName: { type: String, required: true, trim: true, maxlength: 100 },
    category: {
      type: String,
      enum: [
        // Phase 2.3 Canonical Taxonomy Categories
        'Frontend Development',
        'Backend Development',
        'Full Stack Development',
        'Programming Languages',
        'Databases',
        'Cloud Computing',
        'DevOps',
        'Data Science',
        'Artificial Intelligence',
        'Machine Learning',
        'Cybersecurity',
        'Mobile Development',
        'UI/UX Design',
        'Product Management',
        'Business and Analytics',
        'Testing and QA',
        'Soft Skills',
        'Other',
        // Legacy Phase 2.2 Categories (preserved for historical records)
        'Frontend',
        'Backend',
        'Full Stack',
        'Cloud and DevOps',
        'Data and Analytics',
        'AI and Machine Learning',
        'Database',
        'Design',
        'Product and Management',
      ],
      default: 'Other',
    },
    proficiency: {
      type: String,
      enum: ['beginner', 'intermediate', 'advanced', 'expert', 'unknown'],
      default: 'unknown',
    },
    source: {
      type: String,
      enum: ['manual', 'parsed', 'project'],
      default: 'manual',
    },
    sources: {
      type: [String],
      default: ['manual'],
    },
    verified: {
      type: Boolean,
      default: false,
    },
  },
  { _id: false }
)

const studentProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    fullName: { type: String, default: '' },
    email: { type: String, default: '' },
    phone: { type: String, default: '' },
    location: { type: String, default: '' },
    college: { type: String, default: '' },
    degree: { type: String, default: '' },
    classOf: { type: String, default: '' },
    headline: { type: String, default: 'SkillBridge Candidate' },
    about: { type: String, default: '' },
    portfolioUrl: { type: String, default: '' },
    linkedinUrl: { type: String, default: '' },
    githubUrl: { type: String, default: '' },
    openToWork: { type: Boolean, default: true },
    avatarUrl: { type: String, default: null },
    initials: { type: String, default: 'ST' },
    title: { type: String, default: 'Start your career journey with SkillBridge.' },
    description: { type: String, default: 'Complete your profile sections to stand out to verified recruiters.' },
    resumeUploaded: { type: Boolean, default: false },
    resumeFileName: { type: String, default: null },
    resumeUpdatedAt: { type: String, default: null },
    skills: { type: [String], default: [] },
    normalizedSkills: { type: [normalizedSkillSchema], default: [] },
    education: { type: [educationSchema], default: [] },
    experience: { type: [experienceSchema], default: [] },
    projects: { type: [projectSchema], default: [] },
    certifications: { type: [certificationSchema], default: [] },
    resumes: { type: [resumeSchema], default: [] },
    savedJobs: { type: [String], default: [] },
    totalExperienceMonths: { type: Number, min: 0, default: 0 },
    primaryDomain: { type: String, default: 'Other' },
    profileVersion: { type: Number, min: 1, default: 1 },
    profileStrength: { type: Number, min: 0, max: 100, default: 20 },
    completeness: { type: mongoose.Schema.Types.Mixed, default: null },
    // Optional student job-search preferences for location/work-mode fit
    preferredLocation: { type: String, trim: true, default: '' },
    preferredWorkModes: {
      type: [String],
      default: [],
    },
    // Phase 2.4 Semantic Matching Vector Embedding (never exposed in default queries or JSON)
    profileEmbedding: {
      type: [Number],
      select: false,
      default: undefined,
    },
    embeddingModel: { type: String, default: null },
    embeddingDimensions: { type: Number, default: null },
    embeddingContentHash: { type: String, default: null },
    embeddingStatus: {
      type: String,
      enum: ['pending', 'fresh', 'stale', 'failed'],
      default: 'pending',
    },
    embeddingUpdatedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        delete ret.__v
        delete ret.profileEmbedding
        return ret
      },
    },
  }
)

studentProfileSchema.index({ 'normalizedSkills.canonicalName': 1 })

export const StudentProfile =
  mongoose.models.StudentProfile || mongoose.model('StudentProfile', studentProfileSchema)
export default StudentProfile

