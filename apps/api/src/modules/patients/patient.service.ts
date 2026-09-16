import { supabase } from "../config/supabase"

export const createPatient = async (full_name: string, phone: string, age: number, sex: 'm' | 'f') => {
    try {
        const patientData = {
            full_name,
            phone,
            age,
            sex
        }

        const { data: newPatient, error } = await supabase
            .from("patients")
            .insert([patientData])
            .select()
            .single()

        if (error) {
            throw error
        }

        return patientData

    } catch (e) {
        console.error("Error al crear registro del paciente", e);
        throw e
    }
}
