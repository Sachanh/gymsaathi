'use strict';
/** ~22 seeded, realistic-looking (fictional) community members. hour is 24h; rates are INR per session. */
const P = (id, name, level, city, area, goal, hour, o = {}) => ({
  id, name, level, city, area, goal, time: { hour, minute: 0 },
  offersCoaching: level === 'experienced' || !!o.coachRate,
  coachRate: o.coachRate ?? null,
  budget: o.budget ?? null,
  years: o.years ?? null,
  rating: o.rating ?? null,
  sessions: o.sessions ?? 0,
  online: !!o.online,
  language: o.language ?? 'hi',
  bio: o.bio ?? '',
  seeded: true,
});
const M = (amount) => ({ amount, per: 'month' });

module.exports = [
  P('s01', 'Rohit Verma', 'experienced', 'Kanpur', 'Kakadeo', 'muscle_gain', 19, { coachRate: 150, years: 6, rating: 4.8, sessions: 64, bio: 'Powerlifting aur bulking. Beginners ko form sikhana pasand hai.' }),
  P('s02', 'Anjali Tiwari', 'experienced', 'Kanpur', 'Swaroop Nagar', 'weight_loss', 7, { coachRate: 200, years: 5, rating: 4.9, sessions: 91, online: true, bio: 'Fat-loss coach, 20 kg khud ghataya. Online bhi guide karti hoon.' }),
  P('s03', 'Deepak Saxena', 'experienced', 'Kanpur', 'Kakadeo', 'weight_loss', 19, { coachRate: 100, years: 4, rating: 4.6, sessions: 38, bio: 'Shaam ki batch, simple ghar ka khana + weights.' }),
  P('s04', 'Sandeep Yadav', 'beginner', 'Kanpur', 'Arya Nagar', 'weight_loss', 19, { budget: M(500), years: 0.3, bio: '3 mahine se gym, saath mein jaane wala dost chahiye.' }),
  P('s05', 'Mohit Gupta', 'intermediate', 'Kanpur', 'Kidwai Nagar', 'muscle_gain', 18, { coachRate: 100, years: 2, rating: 4.4, sessions: 12, bio: 'Chest-back split, beginners ke saath train karta hoon.' }),
  P('s06', 'Imran Khan', 'beginner', 'Kanpur', 'Swaroop Nagar', 'muscle_gain', 18, { budget: M(300), years: 0.2, bio: 'Patla hoon, bulk karna hai.' }),
  P('s07', 'Karan Malhotra', 'experienced', 'Gurugram', 'DLF Phase 3', 'strength', 20, { coachRate: 250, years: 8, rating: 4.9, sessions: 140, language: 'en', bio: 'Strength and mobility coach, ex-state level powerlifter.' }),
  P('s08', 'Neha Sharma', 'beginner', 'Gurugram', 'Sector 56', 'weight_loss', 7, { budget: M(800), years: 0.4, language: 'en', bio: 'Office ke baad nahi, subah gym jaana hai.' }),
  P('s09', 'Vikram Chauhan', 'intermediate', 'Gurugram', 'Sushant Lok', 'fitness', 6, { coachRate: 150, years: 3, rating: 4.5, sessions: 22, bio: 'Morning runner + calisthenics.' }),
  P('s10', 'Aman Khanna', 'experienced', 'Delhi', 'Lajpat Nagar', 'muscle_gain', 19, { coachRate: 200, years: 7, rating: 4.7, sessions: 77, bio: 'Natural bodybuilding, diet planning bhi.' }),
  P('s11', 'Pooja Rawat', 'beginner', 'Delhi', 'Janakpuri', 'weight_loss', 18, { budget: M(600), years: 0.1, bio: 'Bilkul naya, darr lagta hai akele jaane mein.' }),
  P('s12', 'Ritesh Kumar', 'intermediate', 'Delhi', 'Dwarka', 'fitness', 19, { years: 1.5, bio: 'Weekend runner, gym buddy chahiye.' }),
  P('s13', 'Simran Kaur', 'experienced', 'Delhi', 'Rajouri Garden', 'weight_loss', 6, { coachRate: 250, years: 6, rating: 4.9, sessions: 110, language: 'en', bio: 'Certified trainer, women-friendly batch.' }),
  P('s14', 'Arjun Reddy', 'experienced', 'Bengaluru', 'Koramangala', 'muscle_gain', 19, { coachRate: 300, years: 9, rating: 4.8, sessions: 156, online: true, language: 'en', bio: 'Hypertrophy specialist. Kannada, Hindi, English.' }),
  P('s15', 'Divya Nair', 'beginner', 'Bengaluru', 'HSR Layout', 'fitness', 7, { budget: M(1000), years: 0.2, language: 'en', bio: 'Software engineer, wants a consistent morning routine.' }),
  P('s16', 'Suresh Gowda', 'intermediate', 'Bengaluru', 'Indiranagar', 'strength', 20, { coachRate: 150, years: 3, rating: 4.3, sessions: 18, bio: 'Strength basics: squat, bench, deadlift.' }),
  P('s17', 'Faisal Ansari', 'experienced', 'Lucknow', 'Gomti Nagar', 'muscle_gain', 18, { coachRate: 120, years: 5, rating: 4.6, sessions: 52, bio: 'Desi diet, heavy basics.' }),
  P('s18', 'Priya Mishra', 'beginner', 'Lucknow', 'Aliganj', 'weight_loss', 19, { budget: M(400), years: 0.1, bio: 'Shaadi se pehle fit hona hai!' }),
  P('s19', 'Nikhil Patil', 'experienced', 'Mumbai', 'Andheri', 'strength', 6, { coachRate: 300, years: 10, rating: 4.9, sessions: 201, language: 'en', bio: 'Competitive lifter, early-morning batch.' }),
  P('s20', 'Sneha Joshi', 'beginner', 'Pune', 'Kothrud', 'fitness', 18, { budget: M(700), years: 0.2, bio: 'Yoga se gym ki taraf shift ho rahi hoon.' }),
  P('s21', 'Harpreet Singh', 'experienced', 'Jaipur', 'Malviya Nagar', 'weight_loss', 19, { coachRate: 100, years: 5, rating: 4.7, sessions: 70, online: true, bio: 'Budget-friendly online + offline coaching.' }),
  P('s22', 'Gaurav Dubey', 'beginner', 'Gurugram', 'DLF Phase 3', 'strength', 20, { budget: M(1200), years: 0.3, bio: 'Powerlifting seekhna hai, form check chahiye.' }),
];
