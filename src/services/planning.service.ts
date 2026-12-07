import api from '../lib/api';

export interface PlanningAssignment {
  slot: number;
  employeeId: number | null;
  employeeName: string;
  schedule: string;
}

export interface DailyPlanning {
  date: string;
  category: string;
  assignments: PlanningAssignment[];
}

export interface PlanningEmployee { id: number; first_name: string; last_name: string; }

const planningService = {
  async listEmployees() {
    const response = await api.get('/api/planning/employees', { params: { limit: 100, status: 'ACTIF' } });
    return response.data.data as PlanningEmployee[];
  },
  async getDaily(date: string, category: string) {
    return (await api.get('/api/planning', { params: { date, category } })).data.data as DailyPlanning;
  },
  async saveDaily(payload: DailyPlanning) {
    return (await api.put('/api/planning', payload)).data.data as DailyPlanning;
  },
};

export default planningService;
