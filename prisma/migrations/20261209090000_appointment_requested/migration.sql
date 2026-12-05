-- website Book form: a request waits in Bookings until staff confirm it
ALTER TYPE "ParlourAppointmentStatus" ADD VALUE IF NOT EXISTS 'REQUESTED' BEFORE 'BOOKED';
