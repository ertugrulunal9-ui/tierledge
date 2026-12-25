import rawBundle from '../data/bundle.json';
import { creditsView } from '../lib/creditsView';
import { loadCreditProfile, saveCreditProfile } from '../lib/profileStore';
import type { CreditProfile, Dataset } from '../lib/types';

const ds = rawBundle as Dataset;
const profile: CreditProfile = loadCreditProfile();

const fltCompany = document.getElementById('flt-company') as HTMLSelectElement;
const fltFunding = document.getElementById('flt-funding') as HTMLSelectElement;
const fltCategory = document.getElementById('flt-category') as HTMLSelectElement;
const fltStudent = document.getElementById('flt-student') as HTMLInputElement;

function syncInputs(): void {
  fltCompany.value = profile.company_status;
  fltFunding.value = profile.funding_stage;
  fltCategory.value = profile.category;
  fltStudent.checked = profile.is_student_or_oss;
}

function render(): void {
  saveCreditProfile(profile);
  const view = creditsView(ds, profile);
  document.getElementById('sum-eligible')!.textContent = view.eligible;
  document.getElementById('sum-headline')!.textContent = view.headline;
  document.getElementById('sum-realistic')!.textContent = view.realistic;
  document.getElementById('credits-grid')!.innerHTML = view.grid;
}

fltCompany.addEventListener('change', (e) => { profile.company_status = (e.target as HTMLSelectElement).value; render(); });
fltFunding.addEventListener('change', (e) => { profile.funding_stage = (e.target as HTMLSelectElement).value; render(); });
fltCategory.addEventListener('change', (e) => { profile.category = (e.target as HTMLSelectElement).value; render(); });
fltStudent.addEventListener('change', (e) => { profile.is_student_or_oss = (e.target as HTMLInputElement).checked; render(); });

syncInputs();
render();
