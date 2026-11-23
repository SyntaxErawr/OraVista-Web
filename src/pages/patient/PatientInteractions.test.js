import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import RecordsPage from "./K_RecordsPage";
import DashboardPage from "./J_DashboardPage";
import BookingPage from "./H_BookingPage";
import SignupPage from "./C_SignupPage";
import BillingsPage from "./M_BillingsPage";
import AppointmentsPage from "./F_AppointmentsPage";
import ProfilePage from "./I_ProfilePage";

const mockNavigate = jest.fn();
let mockLocation;
jest.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => mockLocation,
  Link: ({ to, children, ...props }) => <a href={to} {...props}>{children}</a>,
}), { virtual: true });
jest.mock("jspdf", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("jspdf-autotable", () => ({ __esModule: true, default: jest.fn() }));

const originalFetch = global.fetch;
const reply = (data, ok = true) => ({ ok, json: async () => data });
const patient = { id: 7, firstName: "Preview", lastName: "Patient", selectedBranch: "Gil Puyat, Pasay", branch: "Gil Puyat, Pasay" };

const calendarDay = new Date();
const bookingDay = `${calendarDay.getFullYear()}-${String(calendarDay.getMonth() + 1).padStart(2, '0')}-${String(calendarDay.getDate()).padStart(2, '0')}`;

beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(Date.parse(`${bookingDay}T08:00:00+08:00`));
  window.innerWidth = 1440;
  mockLocation = { pathname: "/dashboard" };
  localStorage.setItem("user", JSON.stringify(patient));
  global.fetch = jest.fn(async () => reply([]));
  mockNavigate.mockClear();
});
afterEach(() => { localStorage.clear(); global.fetch = originalFetch; jest.restoreAllMocks(); });

test("records search filters only dentist-verified saved diagnoses", async () => {
  global.fetch.mockImplementation(async url => reply(url.includes("patient-final-diagnoses") ? [
    { id: 1, scan_date: "2026-09-10", clinical_notes: "Follow-up review", ai_findings: { human_verified: true, annotations: [{ name: "Saved finding alpha" }] } },
    { id: 2, scan_date: "2026-09-11", clinical_notes: "Routine cleaning", ai_findings: { human_verified: true, annotations: [] } },
    { id: 3, clinical_notes: "Unverified result", ai_findings: { human_verified: false } },
  ] : {}));
  render(<RecordsPage />);
  await screen.findByText("Final Diagnosis #1");
  expect(screen.queryByText("Unverified result")).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("searchbox", { name: "Search saved diagnoses" }), { target: { value: "alpha" } });
  expect(screen.getByText("Final Diagnosis #1")).toBeInTheDocument();
  expect(screen.queryByText("Final Diagnosis #2")).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "unmatched" } });
  expect(screen.getByText(/No saved diagnoses match/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Apply" })).not.toBeInTheDocument();
});

test("dashboard history search works on mobile without a placeholder inbox", async () => {
  window.innerWidth = 390;
  global.fetch.mockImplementation(async url => reply(url.includes("user-appointments") ? [
    { id: 1, service_type: "Cleaning", dentist_name: "Dr. Test", status: "Completed", appointment_date: "2026-01-01", appointment_time: "10:00 AM" },
    { id: 2, service_type: "Restoration", dentist_name: "Dr. Test", status: "Cancelled", appointment_date: "2026-01-02", appointment_time: "10:00 AM" },
  ] : []));
  render(<DashboardPage />);
  await screen.findByRole("cell", { name: "Cleaning" });
  fireEvent.change(screen.getByRole("searchbox", { name: "Search appointment history" }), { target: { value: "completed" } });
  expect(screen.getByRole("cell", { name: "Cleaning" })).toBeInTheDocument();
  expect(screen.queryByRole("cell", { name: "Restoration" })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "unmatched" } });
  expect(screen.getByText(/No appointments match/)).toBeInTheDocument();
  expect(document.querySelector(".patient-mail-btn")).toBeNull();
  expect(document.querySelector('[inert]')).toHaveAttribute("aria-hidden", "true");
});

async function chooseBooking() {
  fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "General Dentistry" } });
  fireEvent.change(screen.getAllByRole("combobox")[1], { target: { value: "Dra. Theresa Madrid" } });
  fireEvent.click(screen.getByRole("button", { name: /^Oral Prophylaxis/ }));
  const date = [...document.querySelectorAll('button[aria-pressed]')].find(button => !button.disabled);
  expect(date).toBeTruthy();
  fireEvent.click(date);
  await waitFor(() => expect(screen.getByRole("button", { name: /Refresh/ })).not.toBeDisabled());
}

test("booking failures are visible and submission cannot repeat while waiting", async () => {
  let finish;
  global.fetch.mockImplementation(async (url, options) => options?.method === "POST"
    ? new Promise(resolve => { finish = resolve; }) : reply([]));
  render(<BookingPage />);
  await chooseBooking();
  const slot = screen.getAllByRole("button").find(button => /10:00 AM/.test(button.textContent) && !button.disabled);
  expect(slot).toBeTruthy();
  fireEvent.click(slot);
  fireEvent.click(screen.getByRole("button", { name: "Confirm Appointment" }));
  const dialog = screen.getByRole("dialog", { name: "Confirm Appointment?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
  expect(within(dialog).getByRole("button", { name: "Submitting..." })).toBeDisabled();
  finish(reply({ message: "That slot is no longer available." }, false));
  await screen.findByRole("alert");
  expect(within(dialog).getByRole("alert")).toHaveTextContent("That slot is no longer available.");
  expect(global.fetch.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(1);
});

test("failed availability checks show recovery instructions and prevent selecting unchecked slots", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  global.fetch.mockResolvedValue(reply({ message: "Offline" }, false));
  render(<BookingPage />);
  await chooseBooking();
  expect(screen.getByRole("alert")).toHaveTextContent(/could not check available times/);
  expect(screen.getByRole("button", { name: "Confirm Appointment" })).toBeDisabled();
  console.error.mockRestore();
});

test("successful booking keeps the existing endpoint and appointment payload", async () => {
  render(<BookingPage />);
  await chooseBooking();
  fireEvent.click(screen.getAllByRole("button").find(button => /10:00 AM/.test(button.textContent) && !button.disabled));
  fireEvent.click(screen.getByRole("button", { name: "Confirm Appointment" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm" }));
  await screen.findByRole("dialog", { name: "Appointment Booked!" });
  const request = global.fetch.mock.calls.find(([, options]) => options?.method === "POST");
  expect(request[0]).toMatch(/\/api\/book-appointment$/);
  expect(JSON.parse(request[1].body)).toEqual({
    user_id: 7, service_type: "Oral Prophylaxis", dentist_name: "Dra. Theresa Madrid",
    appointment_date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), appointment_time: "10:00 AM", amount: 500, branch: "Gil Puyat, Pasay",
  });
});

test("booking requires a treatment and changing it clears the selected time", async () => {
  render(<BookingPage />);
  fireEvent.change(screen.getByRole("combobox", { name: "Select Service" }), { target: { value: "General Dentistry" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Select Dentist" }), { target: { value: "Dra. Theresa Madrid" } });
  fireEvent.click([...document.querySelectorAll('button[aria-pressed]')].find(button => !button.disabled));
  await waitFor(() => expect(screen.getByRole("button", { name: /Refresh/ })).not.toBeDisabled());
  fireEvent.click(screen.getAllByRole("button").find(button => /10:00 AM/.test(button.textContent) && !button.disabled));
  expect(screen.getByRole("button", { name: "Confirm Appointment" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /^Oral Prophylaxis/ }));
  expect(screen.getByRole("button", { name: "Confirm Appointment" })).toBeDisabled();
  fireEvent.click(screen.getAllByRole("button").find(button => /10:00 AM/.test(button.textContent) && !button.disabled));
  expect(screen.getByRole("button", { name: "Confirm Appointment" })).not.toBeDisabled();
  expect(global.fetch.mock.calls.every(([, options]) => !options?.method)).toBe(true);
});

test("successful rescheduling keeps the existing request contract", async () => {
  mockLocation = { pathname: "/booking", state: { mode: "reschedule", appointmentId: 42, currentService: "Oral Prophylaxis", currentDentist: "Dra. Theresa Madrid", currentDate: bookingDay, currentTime: "10:00 AM" } };
  render(<BookingPage />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Submit Reschedule Request" })).not.toBeDisabled());
  fireEvent.click(screen.getByRole("button", { name: "Submit Reschedule Request" }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Submit Request" }));
  await screen.findByRole("dialog", { name: "Reschedule Request Submitted!" });
  const request = global.fetch.mock.calls.find(([, options]) => options?.method === "POST");
  expect(request[0]).toMatch(/\/api\/request-reschedule$/);
  expect(JSON.parse(request[1].body)).toEqual({ appointment_id: 42, user_id: 7, requested_date: bookingDay, requested_time: "10:00 AM" });
});

test("leaving rescheduling returns to appointments instead of clearing locked fields", async () => {
  mockLocation = { pathname: "/booking", state: { mode: "reschedule", appointmentId: 1, currentService: "Oral Prophylaxis", currentDentist: "Dra. Theresa Madrid", currentDate: bookingDay, currentTime: "10:00 AM" } };
  render(<BookingPage />);
  await waitFor(() => expect(screen.getByRole("button", { name: /Refresh/ })).not.toBeDisabled());
  fireEvent.click(screen.getByRole("button", { name: "Back to Appointments" }));
  expect(mockNavigate).toHaveBeenCalledWith("/appointments");
  expect(global.fetch.mock.calls.every(([, options]) => !options?.method)).toBe(true);
});

test("signup reports a non-email server failure", async () => {
  global.fetch.mockResolvedValue(reply({ message: "Registration is temporarily unavailable." }, false));
  render(<SignupPage />);
  for (const [name, value] of Object.entries({ firstName: "Test", lastName: "Patient", email: "test@gmail.com", phone: "09123456789", password: "Preview1!", confirmPassword: "Preview1!" })) {
    fireEvent.change(document.querySelector(`input[name="${name}"]`), { target: { value } });
  }
  fireEvent.click(screen.getByRole("button", { name: "CREATE ACCOUNT" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Registration is temporarily unavailable.");
});

const fillSignup = (overrides = {}) => {
  const values = { firstName: "Test", lastName: "Patient", email: "test@example.com", phone: "09123456789", password: "Preview1!", confirmPassword: "Preview1!", ...overrides };
  for (const [name, value] of Object.entries(values)) fireEvent.change(document.querySelector(`input[name="${name}"]`), { target: { value } });
};

test("signup includes phone, normalizes email and accepts a twenty-character name", async () => {
  global.fetch.mockResolvedValue(reply({}, true));
  localStorage.setItem("tempBranch", "Pasay");
  render(<SignupPage />);
  fillSignup({ firstName: "ABCDEFGHIJKLMNOPQRST", email: " Test@Example.com " });
  fireEvent.click(screen.getByRole("button", { name: "CREATE ACCOUNT" }));
  expect(await screen.findByText("Success!")).toBeInTheDocument();
  expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ firstName: "ABCDEFGHIJKLMNOPQRST", lastName: "Patient", email: "test@example.com", phone: "09123456789", password: "Preview1!", branch: "Pasay", role: "patient" });
});

test.each([
  ["phone", "", "This field is required."],
  ["phone", "09123", "Enter an 11-digit mobile number starting with 09."],
  ["email", "patient@", "Enter a valid email address."],
  ["firstName", "ABCDEFGHIJKLMNOPQRSTU", "Use 20 characters or fewer."],
  ["password", "short", "Password does not meet requirements."],
  ["confirmPassword", "Different1!", "Passwords do not match."],
])("signup shows %s validation at the input and prevents submission", (field, value, message) => {
  render(<SignupPage />);
  fillSignup({ [field]: value });
  fireEvent.click(screen.getByRole("button", { name: "CREATE ACCOUNT" }));
  expect(document.querySelector(`input[name="${field}"]`)).toHaveAttribute("aria-describedby", `${field}-error`);
  expect(document.getElementById(`${field}-error`)).toHaveTextContent(message);
  expect(global.fetch).not.toHaveBeenCalled();
});

test("server field errors appear separately and clear for a successful retry", async () => {
  global.fetch.mockResolvedValueOnce(reply({ message: "Check your details", errors: { email: "Email already registered.", phone: "Check this phone number." } }, false)).mockResolvedValueOnce(reply({}, true));
  render(<SignupPage />);
  fillSignup();
  fireEvent.click(screen.getByRole("button", { name: "CREATE ACCOUNT" }));
  expect(await screen.findByText("Email already registered.")).toHaveAttribute("id", "email-error");
  expect(screen.getByText("Check this phone number.")).toHaveAttribute("id", "phone-error");
  expect(screen.queryByText("Check your details")).not.toBeInTheDocument();
  fillSignup({ email: "new@example.com", phone: "09987654321" });
  fireEvent.click(screen.getByRole("button", { name: "CREATE ACCOUNT" }));
  expect(await screen.findByText("Success!")).toBeInTheDocument();
});

test("legacy duplicate-email responses are not duplicated in a summary", async () => {
  global.fetch.mockResolvedValue(reply({ message: "Email already registered." }, false));
  render(<SignupPage />);
  fillSignup();
  fireEvent.click(screen.getByRole("button", { name: "CREATE ACCOUNT" }));
  expect(await screen.findByRole("alert")).toHaveAttribute("id", "email-error");
  expect(screen.getAllByText("Email already registered.")).toHaveLength(1);
});

test("a rejected profile upload restores the saved photo and offers visible feedback", async () => {
  const create = URL.createObjectURL;
  const revoke = URL.revokeObjectURL;
  URL.createObjectURL = jest.fn(() => "blob:temporary-photo");
  URL.revokeObjectURL = jest.fn();
  localStorage.setItem("user", JSON.stringify({ ...patient, profile_picture: "oldphoto.png" }));
  global.fetch.mockResolvedValue(reply({ message: "Photo upload was rejected." }, false));
  render(<ProfilePage />);
  fireEvent.click(screen.getByRole("button", { name: "Edit Photo" }));
  fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [new File(["image"], "photo.png", { type: "image/png" })] } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Photo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm Photo' }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Photo upload was rejected.");
  expect(screen.getByRole("img", { name: "Profile photo" }).style.backgroundImage).toContain("blob:temporary-photo");
  expect(JSON.parse(localStorage.getItem("user")).profile_picture).toBe("oldphoto.png");
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel Photo' }));
  expect(screen.getByRole('img', { name: 'Profile photo' }).style.backgroundImage).toContain('oldphoto.png');
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:temporary-photo");
  URL.createObjectURL = create;
  URL.revokeObjectURL = revoke;
});

test.each([[BillingsPage, /billing information/], [AppointmentsPage, /load your appointments/]])("read failures offer Retry instead of silently showing empty data", async (Page, message) => {
  const log = jest.spyOn(console, "error").mockImplementation(() => {});
  global.fetch.mockResolvedValue(reply({}, false));
  render(<Page />);
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  global.fetch.mockResolvedValue(reply([]));
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  log.mockRestore();
});


test('records with no saved assessments show honest empty states without an error banner', async () => {
 global.fetch.mockImplementation(async url => {
  if (url.includes('patient-final-diagnoses')) return reply([]);
  return { ok: false, status: 404, json: async () => ({ detail: url.endsWith('/analytics') ? 'Analytics for patient 7 not found.' : 'No risk assessment found for patient ID 7.' }) };
 });
 render(<RecordsPage />);
 await screen.findByText('No health history has been recorded yet.');
 expect(screen.getByText('No risk assessment has been saved yet.')).toBeInTheDocument();
 expect(screen.queryByRole('alert')).toBeNull();
});

test('records preserve a successful section when the other fails, and retry clears stale errors', async () => {
 let failRisk = true;
 global.fetch.mockImplementation(async url => {
  if (url.includes('patient-final-diagnoses')) return reply([]);
  if (url.endsWith('/analytics')) return reply({ brushing_frequency: 'Twice daily' });
  if (failRisk) throw new TypeError('Failed to fetch');
  return reply({ risk_score: 2, health_grade: 'Low' });
 });
 render(<RecordsPage />);
 await screen.findByText('Twice daily');
 expect(screen.getByRole('alert')).toHaveTextContent('Check your connection');
 expect(screen.getByText('Risk assessment could not be loaded.')).toBeInTheDocument();
 failRisk = false; fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
 await screen.findByRole('cell', { name: 'Low' });
 expect(screen.queryByRole('alert')).toBeNull();
});

test("dashboard history paginates ten entries and links to appointment management", async () => {
  global.fetch.mockImplementation(async url => reply(url.includes("user-appointments") ? Array.from({ length: 12 }, (_, i) => ({
    id: i + 1, service_type: "Visit " + (i + 1), dentist_name: "Dr. Test", status: "Completed",
    appointment_date: "2026-01-01", appointment_time: "10:00 AM",
  })) : []));
  render(<DashboardPage />);
  await screen.findByRole("link", { name: "Visit 1" });
  expect(screen.getByRole("link", { name: "Visit 10" })).toHaveAttribute("href", "/appointments");
  expect(screen.queryByRole("link", { name: "Visit 11" })).not.toBeInTheDocument();
  const pagination = screen.getByRole("navigation", { name: "Appointment history pages" });
  fireEvent.click(within(pagination).getByRole("button", { name: "Next" }));
  expect(screen.getByRole("link", { name: "Visit 11" })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Visit 1" })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("searchbox", { name: "Search appointment history" }), { target: { value: "Visit 1" } });
  expect(screen.getByRole("link", { name: "Visit 1" })).toBeInTheDocument();
});

test('web booking disables past and current-minute slots in Manila while keeping future dates available', async () => {
  Date.now.mockReturnValue(Date.parse(`${bookingDay}T10:30:00+08:00`));
  render(<BookingPage />);
  await chooseBooking();
  expect(screen.getByRole('button', { name: /^10:00 AM/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: /^10:30 AM/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: /^11:00 AM/ })).not.toBeDisabled();
  const tomorrow = new Date(`${bookingDay}T12:00:00`);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const futureDay = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
  fireEvent.change(screen.getByRole('combobox', { name: 'Select Date' }), { target: { value: futureDay } });
  await waitFor(() => expect(screen.getByRole('button', { name: /Refresh/ })).not.toBeDisabled());
  expect(screen.getByRole('button', { name: /^10:30 AM/ })).not.toBeDisabled();
});

test('a selected slot expires on clock refresh and a pending confirmation cannot submit a past booking', async () => {
  Date.now.mockReturnValue(Date.parse(`${bookingDay}T10:29:00+08:00`));
  render(<BookingPage />);
  await chooseBooking();
  fireEvent.click(screen.getByRole('button', { name: /^10:30 AM/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm Appointment' }));
  const dialog = screen.getByRole('dialog', { name: 'Confirm Appointment?' });
  act(() => {
    Date.now.mockReturnValue(Date.parse(`${bookingDay}T10:30:00+08:00`));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm', exact: true }));
  });
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Please choose a future date and time.');
  expect(global.fetch.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(0);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel', exact: true }));
  act(() => window.dispatchEvent(new Event('focus')));
  expect(screen.getByRole('button', { name: /^10:30 AM/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Confirm Appointment' })).toBeDisabled();
});

test.each([
  ['General Dentistry','Oral Prophylaxis','Starts ₱500',500],
  ['Orthodontics','Braces Installation','₱4,000 down payment',4000],
  ['Restorative Treatment','Root Canal (RCT)','Case to Case',0],
])('patient booking retains the clinic pricing label for %s / %s', async (category, service, label, amount) => {
  global.fetch.mockImplementation(async (url, options) => options?.method === 'POST' ? reply({booking_ref:'OV-PRICE'}) : reply([]));
  render(<BookingPage />);
  fireEvent.change(screen.getAllByRole('combobox')[0],{target:{value:category}});
  fireEvent.change(screen.getAllByRole('combobox')[1],{target:{value:'Dra. Theresa Madrid'}});
  fireEvent.click(screen.getByRole('button',{name:new RegExp('^'+service.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))}));
  const date=[...document.querySelectorAll('button[aria-pressed]')].find(button=>!button.disabled);
  fireEvent.click(date);
  await waitFor(()=>expect(screen.getByRole('button',{name:/^10:00 AM/})).not.toBeDisabled());
  fireEvent.click(screen.getByRole('button',{name:/^10:00 AM/}));
  fireEvent.click(screen.getByRole('button',{name:'Confirm Appointment'}));
  const dialog=screen.getByRole('dialog',{name:'Confirm Appointment?'});
  expect(within(dialog).getByText(label)).toBeInTheDocument();
  expect(within(dialog).queryByText(/₱0(?:\.00)?$/)).not.toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button',{name:'Confirm',exact:true}));
  await screen.findByText('Appointment Booked!');
  const [,options]=global.fetch.mock.calls.find(([,options])=>options?.method==='POST');
  expect(JSON.parse(options.body).amount).toBe(amount);
});
