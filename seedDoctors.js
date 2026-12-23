import "dotenv/config";
import { MongoClient } from "mongodb";

const CONFIRM_FLAG = "--confirm";
const APPLY = process.argv.includes(CONFIRM_FLAG);

const DEMO_DOCTORS = [
  {
    name: "Dr. Ayesha Rahman",
    email: "ayesha.rahman.demo@example.com",
    specialization: "Cardiology",
    qualifications: ["MBBS", "FCPS (Cardiology)"],
    experience: 12,
    consultationFee: 1500,
    availability: { Sun: ["04:00", "05:00"], Tue: ["04:00", "05:00"], Thu: ["04:00", "05:00"] },
    bio: "Fictional demo cardiologist profile for MediBridge testing. Focuses on heart health and preventive care.",
  },
  {
    name: "Dr. Imran Hossain",
    email: "imran.hossain.demo@example.com",
    specialization: "Dermatology",
    qualifications: ["MBBS", "DDV"],
    experience: 9,
    consultationFee: 1200,
    availability: { Mon: ["06:00", "07:00"], Wed: ["06:00", "07:00"], Sat: ["06:00", "07:00"] },
    bio: "Fictional demo dermatologist profile for MediBridge testing. Handles common skin and hair concerns.",
  },
  {
    name: "Dr. Nusrat Jahan",
    email: "nusrat.jahan.demo@example.com",
    specialization: "Pediatrics",
    qualifications: ["MBBS", "DCH"],
    experience: 8,
    consultationFee: 1000,
    availability: { Sun: ["03:00", "04:00"], Mon: ["03:00", "04:00"], Wed: ["03:00", "04:00"] },
    bio: "Fictional demo pediatrician profile for MediBridge testing. Provides child wellness and routine care guidance.",
  },
  {
    name: "Dr. Farhan Ahmed",
    email: "farhan.ahmed.demo@example.com",
    specialization: "Orthopedic",
    qualifications: ["MBBS", "MS (Orthopedics)"],
    experience: 11,
    consultationFee: 1400,
    availability: { Tue: ["08:00", "09:00"], Thu: ["08:00", "09:00"], Sat: ["08:00", "09:00"] },
    bio: "Fictional demo orthopedic profile for MediBridge testing. Helps with bone, joint, and mobility issues.",
  },
  {
    name: "Dr. Samira Kabir",
    email: "samira.kabir.demo@example.com",
    specialization: "General Physician",
    qualifications: ["MBBS", "FCPS (Medicine)"],
    experience: 10,
    consultationFee: 900,
    availability: { Sun: ["09:00", "10:00"], Mon: ["09:00", "10:00"], Tue: ["09:00", "10:00"] },
    bio: "Fictional demo general physician profile for MediBridge testing. Supports primary care and follow-ups.",
  },
  {
    name: "Dr. Nadia Chowdhury",
    email: "nadia.chowdhury.demo@example.com",
    specialization: "Gynecologist",
    qualifications: ["MBBS", "FCPS (Gynecology & Obstetrics)"],
    experience: 13,
    consultationFee: 1600,
    availability: { Sun: ["05:00", "06:00"], Wed: ["05:00", "06:00"], Thu: ["05:00", "06:00"] },
    bio: "Fictional demo gynecologist profile for MediBridge testing. Focuses on women's health consultations.",
  },
  {
    name: "Dr. Tanvir Hasan",
    email: "tanvir.hasan.demo@example.com",
    specialization: "Neurologist",
    qualifications: ["MBBS", "MD (Neurology)"],
    experience: 14,
    consultationFee: 1800,
    availability: { Mon: ["08:00", "09:00"], Tue: ["08:00", "09:00"], Thu: ["08:00", "09:00"] },
    bio: "Fictional demo neurologist profile for MediBridge testing. Supports headache, nerve, and follow-up consultations.",
  },
  {
    name: "Dr. Mahir Alam",
    email: "mahir.alam.demo@example.com",
    specialization: "Dentist",
    qualifications: ["BDS", "FCPS (Oral & Maxillofacial Surgery)"],
    experience: 7,
    consultationFee: 1100,
    availability: { Sat: ["04:00", "05:00"], Sun: ["04:00", "05:00"], Tue: ["04:00", "05:00"] },
    bio: "Fictional demo dentist profile for MediBridge testing. Covers dental checkups and oral care advice.",
  },
  {
    name: "Dr. Rafiul Islam",
    email: "rafiul.islam.demo@example.com",
    specialization: "Psychiatrist",
    qualifications: ["MBBS", "MD (Psychiatry)"],
    experience: 9,
    consultationFee: 1300,
    availability: { Mon: ["10:00", "11:00"], Wed: ["10:00", "11:00"], Fri: ["10:00", "11:00"] },
    bio: "Fictional demo psychiatrist profile for MediBridge testing. Provides mental health consultation support.",
  },
  {
    name: "Dr. Lubna Karim",
    email: "lubna.karim.demo@example.com",
    specialization: "General Physician",
    qualifications: ["MBBS", "MPH"],
    experience: 6,
    consultationFee: 800,
    availability: { Tue: ["03:00", "04:00"], Thu: ["03:00", "04:00"], Sat: ["03:00", "04:00"] },
    bio: "Fictional demo general physician profile for MediBridge testing. Handles common illnesses and routine advice.",
  },
];

const requireEnv = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
};

const main = async () => {
  const uri = requireEnv("MONGODB_URI");
  const dbName = requireEnv("DB_NAME");

  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(dbName);
  const users = db.collection("users");
  const doctors = db.collection("doctors");

  await users.createIndex({ email: 1 }, { unique: true, name: "uniq_users_email" }).catch(() => {});
  await doctors.createIndex({ userId: 1 }, { unique: true, name: "uniq_doctor_user" }).catch(() => {});

  console.log(APPLY ? "MODE: APPLY (--confirm)" : "MODE: DRY RUN (no writes). Use --confirm to apply.");
  console.log(`Database: ${dbName}`);

  let createdUsers = 0;
  let createdDoctors = 0;
  let updatedDoctors = 0;
  let skipped = 0;

  for (const demo of DEMO_DOCTORS) {
    const email = demo.email.toLowerCase();
    const existingUser = await users.findOne({ email });

    if (existingUser && existingUser.isDemo !== true) {
      console.log(`SKIP  ${email} (real/non-demo user already exists)`);
      skipped += 1;
      continue;
    }

    let userId = existingUser?._id;
    if (!existingUser) {
      const now = new Date();
      const doc = {
        name: demo.name,
        email,
        role: "doctor",
        isBlocked: false,
        isDemo: true,
        doctorRequest: "approved",
        createdAt: now,
        updatedAt: now,
        // No password, no googleId (demo account cannot be logged into via password/google).
      };
      if (APPLY) {
        const result = await users.insertOne(doc);
        userId = result.insertedId;
        console.log(`CREATE user   ${email}`);
      } else {
        console.log(`PLAN   create user   ${email}`);
      }
      createdUsers += 1;
    } else {
      console.log(`KEEP   user   ${email} (existing demo user)`);
    }

    if (!APPLY && !userId) {
      console.log(`PLAN   create doctor ${demo.name}`);
      createdDoctors += 1;
      continue;
    }

    const existingDoctor = await doctors.findOne({ userId });
    const doctorDoc = {
      userId,
      name: demo.name,
      specialization: demo.specialization,
      qualifications: demo.qualifications,
      experience: demo.experience,
      consultationFee: demo.consultationFee,
      availability: demo.availability,
      bio: demo.bio,
      profileImage: "",
      isDemo: true,
      approvalStatus: "approved",
      isActive: true,
      isProfileComplete: true,
      updatedAt: new Date(),
    };

    if (!existingDoctor) {
      if (APPLY) {
        await doctors.insertOne({ ...doctorDoc, createdAt: new Date() });
        console.log(`CREATE doctor ${demo.name}`);
      } else {
        console.log(`PLAN   create doctor ${demo.name}`);
      }
      createdDoctors += 1;
    } else if (existingDoctor.isDemo === true) {
      if (APPLY) {
        await doctors.updateOne({ _id: existingDoctor._id }, { $set: doctorDoc });
        console.log(`UPDATE doctor ${demo.name} (demo only)`);
      } else {
        console.log(`PLAN   update doctor ${demo.name} (demo only)`);
      }
      updatedDoctors += 1;
    } else {
      console.log(`SKIP   doctor ${demo.name} (existing non-demo doctor profile)`);
      skipped += 1;
    }
  }

  console.log("---");
  console.log(JSON.stringify({ mode: APPLY ? "apply" : "dry-run", totalDemoProfiles: DEMO_DOCTORS.length, createdUsers, createdDoctors, updatedDoctors, skipped }, null, 2));
  console.log("No real accounts were overwritten. Demo users have no password and no googleId.");

  await client.close();
};

main().catch((err) => {
  console.error("Seed failed:", err.message);
  process.exit(1);
});
