import React from 'react'
import '@testing-library/jest-dom'
import { vi } from 'vitest'
import {
  mockNotifications,
  mockRecruiterDashboard,
  mockStudentDashboard,
  mockJobListings,
  mockStudentProfile,
  mockResumes,
} from './mocks/mockData'

// Mock window.matchMedia for theme and responsive tests
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
})

// Mock ResizeObserver for Recharts and layout elements
globalThis.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// Mock scrollTo
window.scrollTo = () => {}

// Mock Recharts ResponsiveContainer to prevent width/height 0 warnings in JSDOM
vi.mock('recharts', async (importOriginal) => {
  const original = await importOriginal()
  return {
    ...original,
    ResponsiveContainer: ({ children }) =>
      React.createElement(
        'div',
        { className: 'recharts-responsive-container', style: { width: 800, height: 400 } },
        children
      ),
  }
})

// Global Service Mocks to prevent any real HTTP calls during unit tests
vi.mock('../services/interviewService', () => ({
  interviewService: {
    scheduleInterview: vi.fn().mockResolvedValue({
      id: 'int_mock_1',
      roundNumber: 1,
      roundName: 'Technical Round',
      scheduledAt: '2026-12-20T10:00:00.000Z',
      durationMinutes: 45,
      timezone: 'UTC',
      mode: 'video',
      status: 'scheduled',
      rescheduleHistory: [],
      feedback: null,
    }),
    getApplicationInterviews: vi.fn().mockResolvedValue([]),
    getStudentInterviews: vi.fn().mockResolvedValue([]),
    rescheduleInterview: vi.fn().mockResolvedValue({ id: 'int_mock_1', status: 'rescheduled' }),
    submitFeedback: vi.fn().mockResolvedValue({ id: 'int_mock_1', status: 'completed' }),
    downloadIcs: vi.fn().mockResolvedValue(true),
  },
}))

vi.mock('../services/notificationService', () => ({
  notificationService: {
    getNotifications: vi.fn().mockResolvedValue(mockNotifications),
    markAsRead: vi.fn().mockResolvedValue({ success: true }),
    markAllAsRead: vi.fn().mockResolvedValue({ success: true }),
  },
}))

vi.mock('../services/recruiterService', () => ({
  recruiterService: {
    getDashboard: vi.fn().mockResolvedValue(mockRecruiterDashboard),
    getJobs: vi.fn().mockResolvedValue({ jobs: [], pagination: { total: 0 } }),
    getJobById: vi.fn().mockResolvedValue(null),
    createJob: vi.fn().mockResolvedValue({ id: 'new-job' }),
    updateJob: vi.fn().mockResolvedValue({ success: true }),
    publishJob: vi.fn().mockResolvedValue({ success: true }),
    closeJob: vi.fn().mockResolvedValue({ success: true }),
    deleteJob: vi.fn().mockResolvedValue({ success: true }),
    getCandidates: vi.fn().mockResolvedValue([]),
    getCandidateById: vi.fn().mockResolvedValue(null),
    updateCandidateStage: vi.fn().mockResolvedValue({ success: true }),
    bulkUpdateStage: vi.fn().mockResolvedValue({ updatedCount: 0, updatedApplicationIds: [] }),
    listPipelines: vi.fn().mockResolvedValue({ pipelines: [], pagination: { total: 0 } }),
    createPipeline: vi.fn().mockResolvedValue({ id: 'pipe-1', name: 'Custom Pipeline', stages: [] }),
    updatePipeline: vi.fn().mockResolvedValue({ id: 'pipe-1', name: 'Custom Pipeline', stages: [] }),
    getJobPipeline: vi.fn().mockResolvedValue({
      id: 'pipe-default',
      name: 'Standard Hiring Pipeline',
      stages: [
        { stageId: 'applied', name: 'Applied', canonicalCategory: 'applied', order: 0, color: '#64748B', isTerminal: false, allowedNextStageIds: ['screening'], autoNotifyCandidate: false },
        { stageId: 'hired', name: 'Hired', canonicalCategory: 'hired', order: 1, color: '#059669', isTerminal: true, allowedNextStageIds: [], autoNotifyCandidate: true },
      ],
    }),
    assignPipelineToJob: vi.fn().mockResolvedValue({ id: 'pipe-1', name: 'Assigned Pipeline', stages: [] }),
    getJobBoard: vi.fn().mockResolvedValue({
      jobId: 'job-1',
      pipeline: { id: 'pipe-default', name: 'Standard Hiring Pipeline', stages: [] },
      columns: [],
      totalCandidates: 0,
    }),
    createAssessment: vi.fn().mockResolvedValue({ id: 'asmt-1', title: 'Mock Assessment', type: 'coding', maxScore: 100, passingScore: 60 }),
    listJobAssessments: vi.fn().mockResolvedValue({ assessments: [], submissions: [] }),
    assignAssessment: vi.fn().mockResolvedValue({ assignedCount: 1, submissions: [] }),
    gradeSubmission: vi.fn().mockResolvedValue({ submission: { id: 'asub-1', status: 'graded', passed: true, score: 85 }, autoAdvanceResult: null, message: 'Graded' }),
    scheduleInterview: vi.fn().mockResolvedValue({ success: true }),
    addCandidateNote: vi.fn().mockResolvedValue({ success: true }),
    getDashboardStats: vi.fn().mockResolvedValue(mockRecruiterDashboard.stats),
    getApplications: vi.fn().mockResolvedValue([]),
    getProfile: vi.fn().mockResolvedValue({ companyName: 'Acme Corp' }),
    updateProfile: vi.fn().mockResolvedValue({ success: true }),
  },
}))

vi.mock('../services/studentService', () => ({
  studentService: {
    getDashboard: vi.fn().mockResolvedValue(mockStudentDashboard),
    toggleSaveJob: vi.fn().mockResolvedValue({ success: true }),
    getApplications: vi.fn().mockResolvedValue([]),
    getDashboardStats: vi.fn().mockResolvedValue(mockStudentDashboard.stats),
    getRecommendations: vi.fn().mockResolvedValue({
      recommendations: [],
      recommendationMode: 'personalized',
      retrievalMode: 'mongodb_fallback',
      profileCompletionPrompt: false,
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    }),
    submitRecommendationFeedback: vi.fn().mockResolvedValue({ success: true }),
    getSkillGapAnalysis: vi.fn().mockResolvedValue({
      roadmap: null,
      supportedRoles: ['Frontend Developer', 'Backend Developer'],
    }),
    updateRoadmapSkillProgress: vi.fn().mockResolvedValue({ roadmap: null, profileSynced: false }),
    getAssessments: vi.fn().mockResolvedValue({ assessments: [], pagination: { total: 0 } }),
    submitAssessment: vi.fn().mockResolvedValue({ id: 'asub-1', status: 'submitted' }),
  },
}))

vi.mock('../services/jobService', () => ({
  FALLBACK_JOBS: mockJobListings.jobs,
  MOCK_JOBS: mockJobListings.jobs,
  jobService: {
    getJobs: vi.fn().mockResolvedValue(mockJobListings),
    getJobById: vi.fn().mockImplementation((id) =>
      Promise.resolve(mockJobListings.jobs.find((j) => j.id === id) || mockJobListings.jobs[0])
    ),
    toggleSaveJob: vi.fn().mockResolvedValue({ success: true }),
    applyToJob: vi.fn().mockResolvedValue({ success: true, message: 'Applied successfully' }),
    getApplicationStatus: vi.fn().mockResolvedValue({ hasApplied: false }),
    getAllJobs: vi.fn().mockResolvedValue(mockJobListings.jobs),
    getSavedJobs: vi.fn().mockResolvedValue(mockJobListings.jobs.filter((j) => j.isSaved)),
  },
}))

vi.mock('../services/profileService', () => ({
  profileService: {
    getProfile: vi.fn().mockResolvedValue(mockStudentProfile),
    updateProfile: vi.fn().mockImplementation((updates) =>
      Promise.resolve({ ...mockStudentProfile, ...updates })
    ),
    getResumes: vi.fn().mockResolvedValue(mockResumes),
    uploadResume: vi.fn().mockResolvedValue({ id: 'res-new', name: 'New_Resume.pdf' }),
    deleteResume: vi.fn().mockResolvedValue({ success: true }),
    setDefaultResume: vi.fn().mockResolvedValue({ success: true }),
    triggerResumeParse: vi.fn().mockResolvedValue({ parseJobId: 'rpj-1', status: 'parsed', extractedData: {} }),
    getParseResult: vi.fn().mockResolvedValue({ parseJobId: 'rpj-1', status: 'parsed', extractedData: {} }),
    applyParsedProfile: vi.fn().mockResolvedValue({ profile: {}, status: 'verified' }),
    verifyProfileSkills: vi.fn().mockResolvedValue({ profile: {}, normalizedSkills: [] }),
    getSavedJobs: vi.fn().mockResolvedValue([]),
    removeSavedJob: vi.fn().mockResolvedValue({ success: true }),
    toggleSaveJob: vi.fn().mockResolvedValue({ success: true }),
  },
}))

vi.mock('../services/adminService', () => ({
  adminService: {
    getDashboard: vi.fn().mockResolvedValue({ stats: {}, users: [], jobs: [] }),
    getUsers: vi.fn().mockResolvedValue({ users: [], total: 0 }),
    getJobs: vi.fn().mockResolvedValue({ jobs: [], total: 0 }),
    getReports: vi.fn().mockResolvedValue({ reports: [] }),
    getAuditLogs: vi.fn().mockResolvedValue([]),
    getSettings: vi.fn().mockResolvedValue({}),
    updateSettings: vi.fn().mockResolvedValue({ success: true }),
    suspendUser: vi.fn().mockResolvedValue({ success: true }),
    activateUser: vi.fn().mockResolvedValue({ success: true }),
    approveJob: vi.fn().mockResolvedValue({ success: true }),
    removeJob: vi.fn().mockResolvedValue({ success: true }),
  },
}))

vi.mock('../services/analyticsService', () => ({
  analyticsService: {
    getAdminAnalytics: vi.fn().mockResolvedValue({}),
    getRecruiterAnalytics: vi.fn().mockResolvedValue({}),
    getStudentAnalytics: vi.fn().mockResolvedValue({}),
    getRecommendationAnalytics: vi.fn().mockResolvedValue({
      summary: {
        impressions: 0,
        clicks: 0,
        saves: 0,
        applies: 0,
        dismissals: 0,
        totalEvents: 0,
        ctr: 0,
        saveRate: 0,
        applyConversionRate: 0,
        dismissRate: 0,
        clickToApplyRate: 0,
        avgMatchScoreByAction: {},
      },
      byRank: [],
      trends: [],
      meta: { range: '30d', startDate: null, endDate: new Date().toISOString(), hasData: false },
    }),
  },
}))

vi.mock('../services/skillService', () => ({
  skillService: {
    searchSkills: vi.fn().mockResolvedValue({
      skills: [
        {
          id: 'sk_react',
          canonicalName: 'React',
          slug: 'react',
          category: 'Frontend Development',
          aliases: ['React.js', 'ReactJS'],
          parentSkillSlug: 'javascript',
          matchType: 'exact',
          isFuzzySuggestion: false,
        },
      ],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    }),
    getAdminSkills: vi.fn().mockResolvedValue({
      skills: [],
      categories: ['Frontend Development', 'Backend Development'],
      pagination: { page: 1, limit: 15, total: 0, totalPages: 1 },
    }),
    createSkill: vi.fn().mockResolvedValue({ id: 'sk_new', canonicalName: 'GraphQL', slug: 'graphql' }),
    updateSkill: vi.fn().mockResolvedValue({ id: 'sk_react', canonicalName: 'React', slug: 'react' }),
    mergeSkills: vi.fn().mockResolvedValue({ target: { id: 'sk_react', canonicalName: 'React' }, updatedProfilesCount: 0 }),
  },
}))

// Safety net: Mock apiClient HTTP methods to ensure no raw HTTP calls leak through while preserving token storage helpers
vi.mock('../services/apiClient', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    apiClient: {
      get: vi.fn().mockResolvedValue({ data: { success: true, data: {} } }),
      post: vi.fn().mockResolvedValue({ data: { success: true, data: {} } }),
      put: vi.fn().mockResolvedValue({ data: { success: true, data: {} } }),
      patch: vi.fn().mockResolvedValue({ data: { success: true, data: {} } }),
      delete: vi.fn().mockResolvedValue({ data: { success: true, data: {} } }),
      interceptors: {
        request: { use: vi.fn() },
        response: { use: vi.fn() },
      },
    },
  }
})
