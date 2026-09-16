require('dotenv').config();

const supabase = require('./src/config/supabase');
const express = require("express");
const app = express();

app.use(express.json());

app.get("/", (req, res) => {
  res.send("Hello world");
});


//registrar pacientes
app.post('/patients', async (req, res) => {
  try {
    const { full_name, phone, age, sex } = req.body;

    const { data, error } = await supabase
      .from('patients')
      .insert([
        { full_name, phone, age, sex }
      ])
      .select();

    if (error) {
      return res.status(400).json({ error });
    }

    res.json(data[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


//ver disponibilidad
app.get('/availability', async (req, res) => {
  try {
    const { loc_id, date } = req.query

    if (!loc_id || !date) {
      return res.status(400).json({
        error: "loc_id y date son requeridos"
      })
    }

    const result = await getAvailableSlots(loc_id, date);
    return res.json(result)
  }
  catch (err) {
    res.status(500).json({ error: err.message });
  }
})


//registrar citas
app.post('/appointments', async (req, res) => {
  try {
    const { pat_id, loc_id, reason, date, stime, etime, status } = req.query

    if (!pat_id || !loc_id || !date || !stime || !etime) {
      return res.status(400).json({
        error: "Favor de llenar los campos obligatorios"
      })
    } else {
      return res.json({
        message: "Validación de existencia lista"
      })
    }

    //primero ver en bloked slots si la fecha y hora están disponibles o no (con la función getAvailableSlots)
    //

    const result = await getAvailableSlots(loc_id, date);
    return res.json(result)
    for (x of result) {
      console.log(x.slots);
    }
  }
  catch (err) {
    res.status(500).json({ error: err.message });
  }
})


//funcion que se usa en /availability para obtener espacios disponibles
async function getAvailableSlots(loc_id, date) {
  try {

    const requestedDate = new Date(date + 'T00:00:00')//convertimos date al formato adecuado
    const today = new Date()// obtenemos la fecha de hoy
    today.setHours(0, 0, 0, 0) //establecer la hora para solo considerar el día

    const minDate = new Date(today) //minDate es para sacar la fecha minima   
    minDate.setDate(today.getDate() + 2)

    if (requestedDate < minDate) {
      return {
        available: false,
        message: 'Las citas deben agendarse con al menos dos días de antelación'
      }
    }

    const dayOfWeek = requestedDate.getDay(); //SACAS EL NUMERO DEL DÍA SEGUN LA SEMANA

    const { data: schedule, error: scheduleError } = await supabase //hace la consulta a la ltabla schedules para ver si si hay horario ese día segun la locación
      .from('schedules')
      .select('*')
      .eq('loc_id', loc_id)
      .eq('day_of_week', dayOfWeek)
      .eq('active', true)
      .maybeSingle();



    if (scheduleError || !schedule) {
      return {
        available: false,
        message: 'No hay consulta en esa locación para ese día',
        slots: []
      }
    }

    //checa si hay citas o algo para ese día y lugar
    const { data: appointments, error: appointmentError } = await supabase
      .from('appointments')
      .select('start_time, end_time')
      .eq('location_id', loc_id)
      .eq('appointment_date', date)
      .neq('status', 'cancelled'); //neq not equal

    if (appointmentError) {
      return { error: appointmentError.message }
    }


    //checa los bloqueos para ese día y lugar
    const { data: blockedSlots, error: blockedError } = await supabase
      .from('blocked_slots')
      .select('start_time, end_time')
      .eq('loc_id', loc_id)
      .eq('block_date', date)
      .eq('active', true);

    if (blockedError) {
      return { error: blockedError.message }
    }


    //genera los espacios disponibles
    const slots = generateSlots(
      schedule.start_time,
      schedule.end_time,
      schedule.slot_minutes
    )

    //combina citas y bloqueos para ver ocupados
    const busySlots = [
      ...(appointments || []),
      ...(blockedSlots || [])
    ];

    //filtra los espacios disponibles comparando con los ocupados
    const availableSlots = slots.filter(slot => {
      return !busySlots.some(busy => {
        return timesOverlap(
          slot.start_time,
          slot.end_time,
          busy.start_time,
          busy.end_time
        );
      });
    });

    return {
      available: true,
      loc_id,
      date,
      slots: availableSlots
    }

  }
  catch (err) {
    return res.json({ error: err.message })
  }
}

//generar espacios disponibles
function generateSlots(startTime, endTime, slotMinutes) {
  const slots = []

  let current = timeToMinutes(startTime)
  const end = timeToMinutes(endTime)

  while (current + slotMinutes <= end) {
    const slotStart = minutesToTime(current)
    const slotEnd = minutesToTime(current + slotMinutes)

    slots.push({
      start_time: slotStart,
      end_time: slotEnd
    })

    current += slotMinutes
  }

  return slots
}


//convertir tiempo a minutos
function timeToMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

//convertir minutos a tiempo
function minutesToTime(totalMinutes) {
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00`
}

//verificar si hay solapamiento
function timesOverlap(startA, endA, startB, endB) {
  const aStart = timeToMinutes(startA)
  const aEnd = timeToMinutes(endA)
  const bStart = timeToMinutes(startB)
  const bEnd = timeToMinutes(endB)

  return aStart < bEnd && bStart < aEnd
}

app.listen(3000, () => {
  console.log("Servidor corriendo en el 3000");
});