
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "account_deletions": {
                  Row: {
                    "completed_at": string | null,"household_ids": (string)[],"id": string,"requested_at": string,"status": string,"subject_hash": string,"summary": NonNullable<Json>,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string | null,"household_ids"?: (string)[],"id"?: string,"requested_at"?: string,"status"?: string,"subject_hash": string,"summary"?: NonNullable<Json>,"user_id"?: string | null
                  }
                  Update: {
                    "completed_at"?: string | null,"household_ids"?: (string)[],"id"?: string,"requested_at"?: string,"status"?: string,"subject_hash"?: string,"summary"?: NonNullable<Json>,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"ajustes_privacidad": {
                  Row: {
                    "actualizado_el": string,"eliminacion_habilitada": boolean,"id": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "actualizado_el"?: string,"eliminacion_habilitada"?: boolean,"id"?: boolean
                  }
                  Update: {
                    "actualizado_el"?: string,"eliminacion_habilitada"?: boolean,"id"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"ambitos": {
                  Row: {
                    "color_hex": string | null,"color_token": string,"created_at": string,"household_id": string,"icon_key": string,"id": string,"is_active": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color_hex"?: string | null,"color_token"?: string,"created_at"?: string,"household_id": string,"icon_key"?: string,"id"?: string,"is_active"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "color_hex"?: string | null,"color_token"?: string,"created_at"?: string,"household_id"?: string,"icon_key"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ambitos_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"after_state": Json | null,"before_state": Json | null,"created_at": string,"entity": string,"entity_id": string | null,"household_id": string,"id": number,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"after_state"?: Json | null,"before_state"?: Json | null,"created_at"?: string,"entity": string,"entity_id"?: string | null,"household_id": string,"id"?: never,"user_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"after_state"?: Json | null,"before_state"?: Json | null,"created_at"?: string,"entity"?: string,"entity_id"?: string | null,"household_id"?: string,"id"?: never,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_logs_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"budget_periods": {
                  Row: {
                    "closed_at": string | null,"created_at": string,"end_date": string,"household_id": string,"id": string,"start_date": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "closed_at"?: string | null,"created_at"?: string,"end_date": string,"household_id": string,"id"?: string,"start_date": string,"status"?: string
                  }
                  Update: {
                    "closed_at"?: string | null,"created_at"?: string,"end_date"?: string,"household_id"?: string,"id"?: string,"start_date"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "budget_periods_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"categorias": {
                  Row: {
                    "ambito_id": string,"color_hex": string | null,"color_mode": string,"color_token": string,"created_at": string,"household_id": string,"icon_key": string,"id": string,"is_active": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ambito_id": string,"color_hex"?: string | null,"color_mode"?: string,"color_token"?: string,"created_at"?: string,"household_id": string,"icon_key"?: string,"id"?: string,"is_active"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "ambito_id"?: string,"color_hex"?: string | null,"color_mode"?: string,"color_token"?: string,"created_at"?: string,"household_id"?: string,"icon_key"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "categorias_ambito_id_household_id_fkey"
      columns: ["ambito_id","household_id"]
isOneToOne: false
      referencedRelation: "ambitos"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "categorias_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"data_request_events": {
                  Row: {
                    "actor": string,"created_at": string,"id": number,"request_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor": string,"created_at"?: string,"id"?: never,"request_id": string,"status": string
                  }
                  Update: {
                    "actor"?: string,"created_at"?: string,"id"?: never,"request_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "data_request_events_request_id_fkey"
      columns: ["request_id"]
isOneToOne: false
      referencedRelation: "data_requests"
      referencedColumns: ["id"]
    }
                  ]
                },"data_requests": {
                  Row: {
                    "created_at": string,"detail": string | null,"due_date": string | null,"id": string,"response": string | null,"status": string,"type": string,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"detail"?: string | null,"due_date"?: string | null,"id"?: string,"response"?: string | null,"status"?: string,"type": string,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"detail"?: string | null,"due_date"?: string | null,"id"?: string,"response"?: string | null,"status"?: string,"type"?: string,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"description_shared_contexts": {
                  Row: {
                    "group_key": string,"household_id": string,"subcategoria_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "group_key": string,"household_id": string,"subcategoria_id": string
                  }
                  Update: {
                    "group_key"?: string,"household_id"?: string,"subcategoria_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "description_shared_contexts_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "description_shared_contexts_subcategoria_id_household_id_fkey"
      columns: ["subcategoria_id","household_id"]
isOneToOne: false
      referencedRelation: "subcategorias"
      referencedColumns: ["id","household_id"]
    }
                  ]
                },"event_commitments": {
                  Row: {
                    "cancelled_at": string | null,"contracted_amount": number,"conversion_method": string,"conversion_snapshot_version": number,"created_at": string,"currency": string,"due_date": string | null,"event_id": string,"event_item_id": string | null,"exchange_rate": number,"exchange_rate_fetched_at": string | null,"exchange_rate_reference_date": string | null,"exchange_rate_source": string,"household_id": string,"id": string,"name": string,"notes": string,"original_amount": number,"original_currency": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancelled_at"?: string | null,"contracted_amount": number,"conversion_method"?: string,"conversion_snapshot_version"?: number,"created_at"?: string,"currency"?: string,"due_date"?: string | null,"event_id": string,"event_item_id"?: string | null,"exchange_rate"?: number,"exchange_rate_fetched_at"?: string | null,"exchange_rate_reference_date"?: string | null,"exchange_rate_source"?: string,"household_id": string,"id"?: string,"name": string,"notes"?: string,"original_amount": number,"original_currency"?: string,"updated_at"?: string
                  }
                  Update: {
                    "cancelled_at"?: string | null,"contracted_amount"?: number,"conversion_method"?: string,"conversion_snapshot_version"?: number,"created_at"?: string,"currency"?: string,"due_date"?: string | null,"event_id"?: string,"event_item_id"?: string | null,"exchange_rate"?: number,"exchange_rate_fetched_at"?: string | null,"exchange_rate_reference_date"?: string | null,"exchange_rate_source"?: string,"household_id"?: string,"id"?: string,"name"?: string,"notes"?: string,"original_amount"?: number,"original_currency"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_commitments_event_id_household_id_fkey"
      columns: ["event_id","household_id"]
isOneToOne: false
      referencedRelation: "event_metrics"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "event_commitments_event_id_household_id_fkey"
      columns: ["event_id","household_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "event_commitments_event_item_id_event_id_household_id_fkey"
      columns: ["event_item_id","event_id","household_id"]
isOneToOne: false
      referencedRelation: "event_item_metrics"
      referencedColumns: ["id","event_id","household_id"]
    },{
      foreignKeyName: "event_commitments_event_item_id_event_id_household_id_fkey"
      columns: ["event_item_id","event_id","household_id"]
isOneToOne: false
      referencedRelation: "event_items"
      referencedColumns: ["id","event_id","household_id"]
    }
                  ]
                },"event_items": {
                  Row: {
                    "conversion_method": string,"conversion_snapshot_version": number,"created_at": string,"event_id": string,"exchange_rate": number,"exchange_rate_fetched_at": string | null,"exchange_rate_reference_date": string | null,"exchange_rate_source": string,"household_id": string,"id": string,"name": string,"original_amount": number,"original_currency": string,"planned_amount": number,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "conversion_method"?: string,"conversion_snapshot_version"?: number,"created_at"?: string,"event_id": string,"exchange_rate"?: number,"exchange_rate_fetched_at"?: string | null,"exchange_rate_reference_date"?: string | null,"exchange_rate_source"?: string,"household_id": string,"id"?: string,"name": string,"original_amount": number,"original_currency"?: string,"planned_amount"?: number,"sort_order"?: number
                  }
                  Update: {
                    "conversion_method"?: string,"conversion_snapshot_version"?: number,"created_at"?: string,"event_id"?: string,"exchange_rate"?: number,"exchange_rate_fetched_at"?: string | null,"exchange_rate_reference_date"?: string | null,"exchange_rate_source"?: string,"household_id"?: string,"id"?: string,"name"?: string,"original_amount"?: number,"original_currency"?: string,"planned_amount"?: number,"sort_order"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_items_event_id_household_id_fkey"
      columns: ["event_id","household_id"]
isOneToOne: false
      referencedRelation: "event_metrics"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "event_items_event_id_household_id_fkey"
      columns: ["event_id","household_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id","household_id"]
    }
                  ]
                },"events": {
                  Row: {
                    "archived_at": string | null,"budget": number,"color_token": string,"created_at": string,"currency": string,"description": string,"event_type": string,"household_id": string,"icon_key": string,"id": string,"is_template": boolean,"name": string,"start_date": string | null,"status": string,"target_date": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"budget"?: number,"color_token"?: string,"created_at"?: string,"currency"?: string,"description"?: string,"event_type"?: string,"household_id": string,"icon_key"?: string,"id"?: string,"is_template"?: boolean,"name": string,"start_date"?: string | null,"status"?: string,"target_date"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"budget"?: number,"color_token"?: string,"created_at"?: string,"currency"?: string,"description"?: string,"event_type"?: string,"household_id"?: string,"icon_key"?: string,"id"?: string,"is_template"?: boolean,"name"?: string,"start_date"?: string | null,"status"?: string,"target_date"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"exchange_rate_quotes": {
                  Row: {
                    "date_requested": string,"fetched_at": string,"rate": number,"reference_date": string,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "date_requested": string,"fetched_at"?: string,"rate": number,"reference_date": string,"source": string
                  }
                  Update: {
                    "date_requested"?: string,"fetched_at"?: string,"rate"?: number,"reference_date"?: string,"source"?: string
                  }
                  Relationships: [
                    
                  ]
                },"expense_fund_allocations": {
                  Row: {
                    "allocation_kind": string,"amount": number,"created_at": string,"exchange_rate": number,"expense_id": string,"fund_amount": number,"fund_currency": string,"fund_id": string,"household_id": string,"id": string,"period_id": string,"rate_reference_date": string | null,"rate_source": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "allocation_kind": string,"amount": number,"created_at"?: string,"exchange_rate"?: number,"expense_id": string,"fund_amount": number,"fund_currency"?: string,"fund_id": string,"household_id": string,"id"?: string,"period_id": string,"rate_reference_date"?: string | null,"rate_source"?: string | null
                  }
                  Update: {
                    "allocation_kind"?: string,"amount"?: number,"created_at"?: string,"exchange_rate"?: number,"expense_id"?: string,"fund_amount"?: number,"fund_currency"?: string,"fund_id"?: string,"household_id"?: string,"id"?: string,"period_id"?: string,"rate_reference_date"?: string | null,"rate_source"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_fund_allocations_expense_id_household_id_fkey"
      columns: ["expense_id","household_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "expense_fund_allocations_fund_id_household_id_fkey"
      columns: ["fund_id","household_id"]
isOneToOne: false
      referencedRelation: "funds"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "expense_fund_allocations_fund_period_fk"
      columns: ["fund_id","period_id"]
isOneToOne: false
      referencedRelation: "funds"
      referencedColumns: ["id","period_id"]
    },{
      foreignKeyName: "expense_fund_allocations_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_fund_allocations_period_id_household_id_fkey"
      columns: ["period_id","household_id"]
isOneToOne: false
      referencedRelation: "budget_periods"
      referencedColumns: ["id","household_id"]
    }
                  ]
                },"expense_templates": {
                  Row: {
                    "ambito_id": string,"categoria_id": string,"created_at": string,"day_of_month": number | null,"default_amount": number | null,"default_fund_id": string | null,"description": string,"event_id": string | null,"expense_type": string,"household_id": string,"id": string,"is_active": boolean,"is_amount_variable": boolean,"name": string,"notes": string | null,"original_currency": string,"payment_method_id": string | null,"recurrence": string,"sort_order": number,"subcategoria_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ambito_id": string,"categoria_id": string,"created_at"?: string,"day_of_month"?: number | null,"default_amount"?: number | null,"default_fund_id"?: string | null,"description": string,"event_id"?: string | null,"expense_type"?: string,"household_id": string,"id"?: string,"is_active"?: boolean,"is_amount_variable"?: boolean,"name": string,"notes"?: string | null,"original_currency"?: string,"payment_method_id"?: string | null,"recurrence"?: string,"sort_order"?: number,"subcategoria_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "ambito_id"?: string,"categoria_id"?: string,"created_at"?: string,"day_of_month"?: number | null,"default_amount"?: number | null,"default_fund_id"?: string | null,"description"?: string,"event_id"?: string | null,"expense_type"?: string,"household_id"?: string,"id"?: string,"is_active"?: boolean,"is_amount_variable"?: boolean,"name"?: string,"notes"?: string | null,"original_currency"?: string,"payment_method_id"?: string | null,"recurrence"?: string,"sort_order"?: number,"subcategoria_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_templates_ambito_id_household_id_fkey"
      columns: ["ambito_id","household_id"]
isOneToOne: false
      referencedRelation: "ambitos"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "expense_templates_categoria_id_ambito_id_fkey"
      columns: ["categoria_id","ambito_id"]
isOneToOne: false
      referencedRelation: "categorias"
      referencedColumns: ["id","ambito_id"]
    },{
      foreignKeyName: "expense_templates_default_fund_id_household_id_fkey"
      columns: ["default_fund_id","household_id"]
isOneToOne: false
      referencedRelation: "funds"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "expense_templates_event_fk"
      columns: ["event_id","household_id"]
isOneToOne: false
      referencedRelation: "event_metrics"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "expense_templates_event_fk"
      columns: ["event_id","household_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "expense_templates_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_templates_payment_method_id_household_id_fkey"
      columns: ["payment_method_id","household_id"]
isOneToOne: false
      referencedRelation: "medios_pago"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "expense_templates_subcategoria_id_categoria_id_fkey"
      columns: ["subcategoria_id","categoria_id"]
isOneToOne: false
      referencedRelation: "subcategorias"
      referencedColumns: ["id","categoria_id"]
    }
                  ]
                },"expense_uncovered": {
                  Row: {
                    "created_at": string,"expense_id": string,"household_id": string,"original_currency": string,"period_id": string,"reason": string,"uncovered_amount": number,"uncovered_original": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expense_id": string,"household_id": string,"original_currency": string,"period_id": string,"reason"?: string,"uncovered_amount": number,"uncovered_original": number
                  }
                  Update: {
                    "created_at"?: string,"expense_id"?: string,"household_id"?: string,"original_currency"?: string,"period_id"?: string,"reason"?: string,"uncovered_amount"?: number,"uncovered_original"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_uncovered_expense_id_household_id_fkey"
      columns: ["expense_id","household_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "expense_uncovered_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expense_uncovered_period_id_household_id_fkey"
      columns: ["period_id","household_id"]
isOneToOne: false
      referencedRelation: "budget_periods"
      referencedColumns: ["id","household_id"]
    }
                  ]
                },"expenses": {
                  Row: {
                    "ambito_id": string,"amount": number,"annulled_at": string | null,"annulled_by": string | null,"categoria_id": string,"conversion_method": string,"conversion_snapshot_version": number,"created_at": string,"created_by": string | null,"currency": string,"description": string,"event_commitment_id": string | null,"event_id": string | null,"event_item_id": string | null,"exchange_rate": number,"exchange_rate_fetched_at": string | null,"exchange_rate_reference_date": string,"exchange_rate_source": string,"expense_date": string,"expense_type": string,"household_id": string,"id": string,"is_recurring": boolean,"notes": string | null,"original_amount": number,"original_currency": string,"payment_method_id": string,"receipt_path": string | null,"status": string,"subcategoria_id": string | null,"template_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ambito_id": string,"amount": number,"annulled_at"?: string | null,"annulled_by"?: string | null,"categoria_id": string,"conversion_method"?: string,"conversion_snapshot_version"?: number,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"description": string,"event_commitment_id"?: string | null,"event_id"?: string | null,"event_item_id"?: string | null,"exchange_rate"?: number,"exchange_rate_fetched_at"?: string | null,"exchange_rate_reference_date": string,"exchange_rate_source"?: string,"expense_date": string,"expense_type"?: string,"household_id": string,"id"?: string,"is_recurring"?: boolean,"notes"?: string | null,"original_amount": number,"original_currency"?: string,"payment_method_id": string,"receipt_path"?: string | null,"status"?: string,"subcategoria_id"?: string | null,"template_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "ambito_id"?: string,"amount"?: number,"annulled_at"?: string | null,"annulled_by"?: string | null,"categoria_id"?: string,"conversion_method"?: string,"conversion_snapshot_version"?: number,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"description"?: string,"event_commitment_id"?: string | null,"event_id"?: string | null,"event_item_id"?: string | null,"exchange_rate"?: number,"exchange_rate_fetched_at"?: string | null,"exchange_rate_reference_date"?: string,"exchange_rate_source"?: string,"expense_date"?: string,"expense_type"?: string,"household_id"?: string,"id"?: string,"is_recurring"?: boolean,"notes"?: string | null,"original_amount"?: number,"original_currency"?: string,"payment_method_id"?: string,"receipt_path"?: string | null,"status"?: string,"subcategoria_id"?: string | null,"template_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "expenses_ambito_id_household_id_fkey"
      columns: ["ambito_id","household_id"]
isOneToOne: false
      referencedRelation: "ambitos"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "expenses_categoria_id_ambito_id_fkey"
      columns: ["categoria_id","ambito_id"]
isOneToOne: false
      referencedRelation: "categorias"
      referencedColumns: ["id","ambito_id"]
    },{
      foreignKeyName: "expenses_event_commitment_fk"
      columns: ["event_commitment_id","event_id","household_id"]
isOneToOne: false
      referencedRelation: "event_commitment_metrics"
      referencedColumns: ["id","event_id","household_id"]
    },{
      foreignKeyName: "expenses_event_commitment_fk"
      columns: ["event_commitment_id","event_id","household_id"]
isOneToOne: false
      referencedRelation: "event_commitments"
      referencedColumns: ["id","event_id","household_id"]
    },{
      foreignKeyName: "expenses_event_fk"
      columns: ["event_id","household_id"]
isOneToOne: false
      referencedRelation: "event_metrics"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "expenses_event_fk"
      columns: ["event_id","household_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "expenses_event_item_fk"
      columns: ["event_item_id","event_id","household_id"]
isOneToOne: false
      referencedRelation: "event_item_metrics"
      referencedColumns: ["id","event_id","household_id"]
    },{
      foreignKeyName: "expenses_event_item_fk"
      columns: ["event_item_id","event_id","household_id"]
isOneToOne: false
      referencedRelation: "event_items"
      referencedColumns: ["id","event_id","household_id"]
    },{
      foreignKeyName: "expenses_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_payment_method_id_household_id_fkey"
      columns: ["payment_method_id","household_id"]
isOneToOne: false
      referencedRelation: "medios_pago"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "expenses_subcategoria_id_categoria_id_fkey"
      columns: ["subcategoria_id","categoria_id"]
isOneToOne: false
      referencedRelation: "subcategorias"
      referencedColumns: ["id","categoria_id"]
    },{
      foreignKeyName: "expenses_template_id_household_id_fkey"
      columns: ["template_id","household_id"]
isOneToOne: false
      referencedRelation: "expense_templates"
      referencedColumns: ["id","household_id"]
    }
                  ]
                },"fund_payment_rules": {
                  Row: {
                    "created_at": string,"effect": string,"fund_id": string,"household_id": string,"id": string,"payment_method_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"effect": string,"fund_id": string,"household_id": string,"id"?: string,"payment_method_id": string
                  }
                  Update: {
                    "created_at"?: string,"effect"?: string,"fund_id"?: string,"household_id"?: string,"id"?: string,"payment_method_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fund_payment_rules_fund_id_household_id_fkey"
      columns: ["fund_id","household_id"]
isOneToOne: false
      referencedRelation: "funds"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "fund_payment_rules_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fund_payment_rules_payment_method_id_household_id_fkey"
      columns: ["payment_method_id","household_id"]
isOneToOne: false
      referencedRelation: "medios_pago"
      referencedColumns: ["id","household_id"]
    }
                  ]
                },"fund_period_budgets": {
                  Row: {
                    "assigned_amount": number,"created_at": string,"fund_id": string,"household_id": string,"id": string,"period_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_amount"?: number,"created_at"?: string,"fund_id": string,"household_id": string,"id"?: string,"period_id": string,"updated_at"?: string
                  }
                  Update: {
                    "assigned_amount"?: number,"created_at"?: string,"fund_id"?: string,"household_id"?: string,"id"?: string,"period_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fund_period_budgets_fund_id_household_id_fkey"
      columns: ["fund_id","household_id"]
isOneToOne: false
      referencedRelation: "funds"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "fund_period_budgets_fund_period_fk"
      columns: ["fund_id","period_id"]
isOneToOne: true
      referencedRelation: "funds"
      referencedColumns: ["id","period_id"]
    },{
      foreignKeyName: "fund_period_budgets_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fund_period_budgets_period_id_household_id_fkey"
      columns: ["period_id","household_id"]
isOneToOne: false
      referencedRelation: "budget_periods"
      referencedColumns: ["id","household_id"]
    }
                  ]
                },"fund_scope_rules": {
                  Row: {
                    "ambito_id": string | null,"categoria_id": string | null,"created_at": string,"effect": string,"fund_id": string,"household_id": string,"id": string,"subcategoria_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "ambito_id"?: string | null,"categoria_id"?: string | null,"created_at"?: string,"effect": string,"fund_id": string,"household_id": string,"id"?: string,"subcategoria_id"?: string | null
                  }
                  Update: {
                    "ambito_id"?: string | null,"categoria_id"?: string | null,"created_at"?: string,"effect"?: string,"fund_id"?: string,"household_id"?: string,"id"?: string,"subcategoria_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "fund_scope_rules_ambito_id_household_id_fkey"
      columns: ["ambito_id","household_id"]
isOneToOne: false
      referencedRelation: "ambitos"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "fund_scope_rules_categoria_id_household_id_fkey"
      columns: ["categoria_id","household_id"]
isOneToOne: false
      referencedRelation: "categorias"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "fund_scope_rules_fund_id_household_id_fkey"
      columns: ["fund_id","household_id"]
isOneToOne: false
      referencedRelation: "funds"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "fund_scope_rules_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fund_scope_rules_subcategoria_id_household_id_fkey"
      columns: ["subcategoria_id","household_id"]
isOneToOne: false
      referencedRelation: "subcategorias"
      referencedColumns: ["id","household_id"]
    }
                  ]
                },"fund_template_payment_rules": {
                  Row: {
                    "created_at": string,"effect": string,"household_id": string,"id": string,"payment_method_id": string,"template_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"effect": string,"household_id": string,"id"?: string,"payment_method_id": string,"template_id": string
                  }
                  Update: {
                    "created_at"?: string,"effect"?: string,"household_id"?: string,"id"?: string,"payment_method_id"?: string,"template_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fund_template_payment_rules_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fund_template_payment_rules_payment_method_id_household_id_fkey"
      columns: ["payment_method_id","household_id"]
isOneToOne: false
      referencedRelation: "medios_pago"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "fund_template_payment_rules_template_id_household_id_fkey"
      columns: ["template_id","household_id"]
isOneToOne: false
      referencedRelation: "fund_templates"
      referencedColumns: ["id","household_id"]
    }
                  ]
                },"fund_template_scope_rules": {
                  Row: {
                    "ambito_id": string | null,"categoria_id": string | null,"created_at": string,"effect": string,"household_id": string,"id": string,"subcategoria_id": string | null,"template_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ambito_id"?: string | null,"categoria_id"?: string | null,"created_at"?: string,"effect": string,"household_id": string,"id"?: string,"subcategoria_id"?: string | null,"template_id": string
                  }
                  Update: {
                    "ambito_id"?: string | null,"categoria_id"?: string | null,"created_at"?: string,"effect"?: string,"household_id"?: string,"id"?: string,"subcategoria_id"?: string | null,"template_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fund_template_scope_rules_ambito_id_household_id_fkey"
      columns: ["ambito_id","household_id"]
isOneToOne: false
      referencedRelation: "ambitos"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "fund_template_scope_rules_categoria_id_household_id_fkey"
      columns: ["categoria_id","household_id"]
isOneToOne: false
      referencedRelation: "categorias"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "fund_template_scope_rules_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "fund_template_scope_rules_subcategoria_id_household_id_fkey"
      columns: ["subcategoria_id","household_id"]
isOneToOne: false
      referencedRelation: "subcategorias"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "fund_template_scope_rules_template_id_household_id_fkey"
      columns: ["template_id","household_id"]
isOneToOne: false
      referencedRelation: "fund_templates"
      referencedColumns: ["id","household_id"]
    }
                  ]
                },"fund_templates": {
                  Row: {
                    "allow_cross_currency": boolean,"color_token": string | null,"created_at": string,"currency": string,"description": string | null,"group_name": string | null,"household_id": string,"icon_key": string | null,"id": string,"is_active": boolean,"is_general": boolean,"name": string,"priority": number,"sort_order": number,"suggested_amount": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_cross_currency"?: boolean,"color_token"?: string | null,"created_at"?: string,"currency"?: string,"description"?: string | null,"group_name"?: string | null,"household_id": string,"icon_key"?: string | null,"id"?: string,"is_active"?: boolean,"is_general"?: boolean,"name": string,"priority"?: number,"sort_order"?: number,"suggested_amount"?: number,"updated_at"?: string
                  }
                  Update: {
                    "allow_cross_currency"?: boolean,"color_token"?: string | null,"created_at"?: string,"currency"?: string,"description"?: string | null,"group_name"?: string | null,"household_id"?: string,"icon_key"?: string | null,"id"?: string,"is_active"?: boolean,"is_general"?: boolean,"name"?: string,"priority"?: number,"sort_order"?: number,"suggested_amount"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "fund_templates_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"funds": {
                  Row: {
                    "allow_cross_currency": boolean,"color_token": string | null,"copied_from": string | null,"created_at": string,"currency": string,"default_amount": number,"description": string | null,"household_id": string,"icon_key": string | null,"id": string,"is_active": boolean,"is_general": boolean,"name": string,"period_id": string,"priority": number,"template_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_cross_currency"?: boolean,"color_token"?: string | null,"copied_from"?: string | null,"created_at"?: string,"currency"?: string,"default_amount"?: number,"description"?: string | null,"household_id": string,"icon_key"?: string | null,"id"?: string,"is_active"?: boolean,"is_general"?: boolean,"name": string,"period_id": string,"priority"?: number,"template_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "allow_cross_currency"?: boolean,"color_token"?: string | null,"copied_from"?: string | null,"created_at"?: string,"currency"?: string,"default_amount"?: number,"description"?: string | null,"household_id"?: string,"icon_key"?: string | null,"id"?: string,"is_active"?: boolean,"is_general"?: boolean,"name"?: string,"period_id"?: string,"priority"?: number,"template_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "funds_copied_from_fkey"
      columns: ["copied_from"]
isOneToOne: false
      referencedRelation: "funds"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "funds_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "funds_period_fk"
      columns: ["period_id","household_id"]
isOneToOne: false
      referencedRelation: "budget_periods"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "funds_template_fk"
      columns: ["template_id","household_id"]
isOneToOne: false
      referencedRelation: "fund_templates"
      referencedColumns: ["id","household_id"]
    }
                  ]
                },"household_members": {
                  Row: {
                    "created_at": string,"household_id": string,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"household_id": string,"role"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"household_id"?: string,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "household_members_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"households": {
                  Row: {
                    "created_at": string,"created_by": string,"id": string,"is_demo": boolean,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"id"?: string,"is_demo"?: boolean,"name"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"id"?: string,"is_demo"?: boolean,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"idempotency_requests": {
                  Row: {
                    "created_at": string,"household_id": string,"key": string,"operation": string,"response": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"household_id": string,"key": string,"operation": string,"response": NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"household_id"?: string,"key"?: string,"operation"?: string,"response"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "idempotency_requests_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"legacy_receipts": {
                  Row: {
                    "bucket": string,"etag": string,"expense_id": string | null,"household_id": string,"object_id": string,"object_version": string,"path": string,"recorded_at": string,"review_status": string,"reviewed_at": string | null,"size_bytes": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket"?: string,"etag": string,"expense_id"?: string | null,"household_id": string,"object_id": string,"object_version": string,"path": string,"recorded_at"?: string,"review_status"?: string,"reviewed_at"?: string | null,"size_bytes"?: number | null
                  }
                  Update: {
                    "bucket"?: string,"etag"?: string,"expense_id"?: string | null,"household_id"?: string,"object_id"?: string,"object_version"?: string,"path"?: string,"recorded_at"?: string,"review_status"?: string,"reviewed_at"?: string | null,"size_bytes"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "legacy_receipts_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"legal_documents": {
                  Row: {
                    "created_at": string,"doc_type": string,"published_at": string | null,"sha256": string,"title": string,"url": string,"version": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"doc_type": string,"published_at"?: string | null,"sha256": string,"title": string,"url": string,"version": string
                  }
                  Update: {
                    "created_at"?: string,"doc_type"?: string,"published_at"?: string | null,"sha256"?: string,"title"?: string,"url"?: string,"version"?: string
                  }
                  Relationships: [
                    
                  ]
                },"medios_pago": {
                  Row: {
                    "color_hex": string | null,"color_token": string,"created_at": string,"household_id": string,"icon_key": string,"id": string,"is_active": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color_hex"?: string | null,"color_token"?: string,"created_at"?: string,"household_id": string,"icon_key"?: string,"id"?: string,"is_active"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "color_hex"?: string | null,"color_token"?: string,"created_at"?: string,"household_id"?: string,"icon_key"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "medios_pago_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"path_reservations": {
                  Row: {
                    "bucket": string,"created_at": string,"object_id": string | null,"path": string,"reason": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket": string,"created_at"?: string,"object_id"?: string | null,"path": string,"reason": string,"updated_at"?: string
                  }
                  Update: {
                    "bucket"?: string,"created_at"?: string,"object_id"?: string | null,"path"?: string,"reason"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"period_fund_snapshots": {
                  Row: {
                    "assigned_amount": number,"consumed_amount": number,"created_at": string,"currency": string,"fund_id": string,"fund_name": string,"household_id": string,"id": string,"is_general": boolean,"period_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_amount": number,"consumed_amount": number,"created_at"?: string,"currency"?: string,"fund_id": string,"fund_name": string,"household_id": string,"id"?: string,"is_general": boolean,"period_id": string
                  }
                  Update: {
                    "assigned_amount"?: number,"consumed_amount"?: number,"created_at"?: string,"currency"?: string,"fund_id"?: string,"fund_name"?: string,"household_id"?: string,"id"?: string,"is_general"?: boolean,"period_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "period_fund_snapshots_fund_id_fkey"
      columns: ["fund_id"]
isOneToOne: false
      referencedRelation: "funds"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "period_fund_snapshots_fund_period_fk"
      columns: ["fund_id","period_id"]
isOneToOne: false
      referencedRelation: "funds"
      referencedColumns: ["id","period_id"]
    },{
      foreignKeyName: "period_fund_snapshots_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "period_fund_snapshots_period_id_household_id_fkey"
      columns: ["period_id","household_id"]
isOneToOne: false
      referencedRelation: "budget_periods"
      referencedColumns: ["id","household_id"]
    }
                  ]
                },"period_plans": {
                  Row: {
                    "completed_at": string | null,"created_at": string,"expenses_stage": string,"funds_stage": string,"household_id": string,"id": string,"period_id": string,"remind_after": string | null,"started_at": string | null,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string | null,"created_at"?: string,"expenses_stage"?: string,"funds_stage"?: string,"household_id": string,"id"?: string,"period_id": string,"remind_after"?: string | null,"started_at"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "completed_at"?: string | null,"created_at"?: string,"expenses_stage"?: string,"funds_stage"?: string,"household_id"?: string,"id"?: string,"period_id"?: string,"remind_after"?: string | null,"started_at"?: string | null,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "period_plans_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "period_plans_period_id_household_id_fkey"
      columns: ["period_id","household_id"]
isOneToOne: false
      referencedRelation: "budget_periods"
      referencedColumns: ["id","household_id"]
    }
                  ]
                },"politica_retencion": {
                  Row: {
                    "categoria": string,"descripcion": string,"dias": number | null,"validado_el": string | null,"validado_por": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "categoria": string,"descripcion": string,"dias"?: number | null,"validado_el"?: string | null,"validado_por"?: string | null
                  }
                  Update: {
                    "categoria"?: string,"descripcion"?: string,"dias"?: number | null,"validado_el"?: string | null,"validado_por"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "avatar_path": string | null,"created_at": string,"date_format": string,"display_currency": string,"display_name": string | null,"household_id": string | null,"onboarding_completed_at": string | null,"onboarding_status": string,"onboarding_step": number,"password_set": boolean,"planning_reminders": boolean,"theme": string,"timezone": string,"tour_status": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_path"?: string | null,"created_at"?: string,"date_format"?: string,"display_currency"?: string,"display_name"?: string | null,"household_id"?: string | null,"onboarding_completed_at"?: string | null,"onboarding_status"?: string,"onboarding_step"?: number,"password_set"?: boolean,"planning_reminders"?: boolean,"theme"?: string,"timezone"?: string,"tour_status"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "avatar_path"?: string | null,"created_at"?: string,"date_format"?: string,"display_currency"?: string,"display_name"?: string | null,"household_id"?: string | null,"onboarding_completed_at"?: string | null,"onboarding_status"?: string,"onboarding_step"?: number,"password_set"?: boolean,"planning_reminders"?: boolean,"theme"?: string,"timezone"?: string,"tour_status"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"security_events": {
                  Row: {
                    "created_at": string,"event": string,"id": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event": string,"id"?: never,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"event"?: string,"id"?: never,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"storage_cleanup_tasks": {
                  Row: {
                    "attempts": number,"bucket": string,"created_at": string,"household_id": string,"id": string,"last_error": string | null,"not_before": string,"path": string,"reason": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"bucket"?: string,"created_at"?: string,"household_id": string,"id"?: string,"last_error"?: string | null,"not_before"?: string,"path": string,"reason": string
                  }
                  Update: {
                    "attempts"?: number,"bucket"?: string,"created_at"?: string,"household_id"?: string,"id"?: string,"last_error"?: string | null,"not_before"?: string,"path"?: string,"reason"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "storage_cleanup_tasks_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"subcategorias": {
                  Row: {
                    "categoria_id": string,"color_hex": string | null,"color_mode": string,"created_at": string,"household_id": string,"icon_key": string,"id": string,"is_active": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "categoria_id": string,"color_hex"?: string | null,"color_mode"?: string,"created_at"?: string,"household_id": string,"icon_key"?: string,"id"?: string,"is_active"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "categoria_id"?: string,"color_hex"?: string | null,"color_mode"?: string,"created_at"?: string,"household_id"?: string,"icon_key"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "subcategorias_categoria_id_household_id_fkey"
      columns: ["categoria_id","household_id"]
isOneToOne: false
      referencedRelation: "categorias"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "subcategorias_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"template_batch_items": {
                  Row: {
                    "amount": number | null,"batch_id": string,"created_at": string,"expense_id": string | null,"household_id": string,"id": string,"outcome": string,"template_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: number | null,"batch_id": string,"created_at"?: string,"expense_id"?: string | null,"household_id": string,"id"?: string,"outcome": string,"template_id": string
                  }
                  Update: {
                    "amount"?: number | null,"batch_id"?: string,"created_at"?: string,"expense_id"?: string | null,"household_id"?: string,"id"?: string,"outcome"?: string,"template_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "template_batch_items_batch_id_household_id_fkey"
      columns: ["batch_id","household_id"]
isOneToOne: false
      referencedRelation: "template_batches"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "template_batch_items_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "template_batch_items_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "template_batch_items_template_id_fkey"
      columns: ["template_id"]
isOneToOne: false
      referencedRelation: "expense_templates"
      referencedColumns: ["id"]
    }
                  ]
                },"template_batches": {
                  Row: {
                    "created_at": string,"executed_by": string | null,"expense_count": number,"household_id": string,"id": string,"idempotency_key": string,"period_id": string,"status": string,"total_amount": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"executed_by"?: string | null,"expense_count"?: number,"household_id": string,"id"?: string,"idempotency_key": string,"period_id": string,"status"?: string,"total_amount"?: number
                  }
                  Update: {
                    "created_at"?: string,"executed_by"?: string | null,"expense_count"?: number,"household_id"?: string,"id"?: string,"idempotency_key"?: string,"period_id"?: string,"status"?: string,"total_amount"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "template_batches_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "template_batches_period_id_household_id_fkey"
      columns: ["period_id","household_id"]
isOneToOne: false
      referencedRelation: "budget_periods"
      referencedColumns: ["id","household_id"]
    }
                  ]
                },"upload_rejections": {
                  Row: {
                    "bucket": string,"created_at": string,"household_id": string | null,"id": string,"path": string,"reason": string,"size_bytes": number | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket": string,"created_at"?: string,"household_id"?: string | null,"id"?: string,"path": string,"reason": string,"size_bytes"?: number | null,"user_id": string
                  }
                  Update: {
                    "bucket"?: string,"created_at"?: string,"household_id"?: string | null,"id"?: string,"path"?: string,"reason"?: string,"size_bytes"?: number | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "upload_rejections_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"user_consents": {
                  Row: {
                    "created_at": string,"doc_type": string | null,"doc_version": string | null,"granted": boolean,"id": string,"purpose": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"doc_type"?: string | null,"doc_version"?: string | null,"granted": boolean,"id"?: string,"purpose": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"doc_type"?: string | null,"doc_version"?: string | null,"granted"?: boolean,"id"?: string,"purpose"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_consents_doc_type_doc_version_fkey"
      columns: ["doc_type","doc_version"]
isOneToOne: false
      referencedRelation: "legal_documents"
      referencedColumns: ["doc_type","version"]
    }
                  ]
                },"validated_uploads": {
                  Row: {
                    "bucket": string,"etag": string,"household_id": string | null,"id": string,"mime": string,"object_id": string,"object_version": string,"path": string,"sha256": string,"size_bytes": number,"status": string,"user_id": string,"validated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket": string,"etag": string,"household_id"?: string | null,"id"?: string,"mime": string,"object_id": string,"object_version": string,"path": string,"sha256": string,"size_bytes": number,"status"?: string,"user_id": string,"validated_at"?: string
                  }
                  Update: {
                    "bucket"?: string,"etag"?: string,"household_id"?: string | null,"id"?: string,"mime"?: string,"object_id"?: string,"object_version"?: string,"path"?: string,"sha256"?: string,"size_bytes"?: number,"status"?: string,"user_id"?: string,"validated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "validated_uploads_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"validation_attempts": {
                  Row: {
                    "created_at": string,"id": number,"kind": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"kind": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"kind"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "event_commitment_metrics": {
                  Row: {
                    "cancelled_at": string | null,"contracted_amount": number,"conversion_method": string,"conversion_snapshot_version": number,"created_at": string,"currency": string,"due_date": string | null,"event_id": string,"event_item_id": string | null,"exchange_rate": number,"exchange_rate_fetched_at": string | null,"exchange_rate_reference_date": string | null,"exchange_rate_source": string,"household_id": string,"id": string,"name": string,"notes": string,"original_amount": number,"original_currency": string,"overpaid": number | null,"paid": number | null,"payment_status": string | null,"pending": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "event_commitments_event_id_household_id_fkey"
      columns: ["event_id","household_id"]
isOneToOne: false
      referencedRelation: "event_metrics"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "event_commitments_event_id_household_id_fkey"
      columns: ["event_id","household_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "event_commitments_event_item_id_event_id_household_id_fkey"
      columns: ["event_item_id","event_id","household_id"]
isOneToOne: false
      referencedRelation: "event_item_metrics"
      referencedColumns: ["id","event_id","household_id"]
    },{
      foreignKeyName: "event_commitments_event_item_id_event_id_household_id_fkey"
      columns: ["event_item_id","event_id","household_id"]
isOneToOne: false
      referencedRelation: "event_items"
      referencedColumns: ["id","event_id","household_id"]
    }
                  ]
                },"event_item_metrics": {
                  Row: {
                    "conversion_method": string,"conversion_snapshot_version": number,"created_at": string,"event_id": string,"exchange_rate": number,"exchange_rate_fetched_at": string | null,"exchange_rate_reference_date": string | null,"exchange_rate_source": string,"household_id": string,"id": string,"name": string,"original_amount": number,"original_currency": string,"paid": number | null,"pending": number | null,"planned_amount": number,"sort_order": number
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "event_items_event_id_household_id_fkey"
      columns: ["event_id","household_id"]
isOneToOne: false
      referencedRelation: "event_metrics"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "event_items_event_id_household_id_fkey"
      columns: ["event_id","household_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id","household_id"]
    }
                  ]
                },"event_metrics": {
                  Row: {
                    "archived_at": string | null,"available": number | null,"budget": number,"color_token": string,"created_at": string,"currency": string,"description": string,"event_type": string,"expense_count": number | null,"household_id": string,"icon_key": string,"id": string,"is_template": boolean,"name": string,"paid": number | null,"paid_percent": number | null,"pending": number | null,"planned_total": number | null,"projected": number | null,"projected_available": number | null,"projected_percent": number | null,"start_date": string | null,"status": string,"target_date": string | null,"unplanned": number | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "events_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "alloc_signature":
{ Args: { "hid": string }; Returns: Json
                           },
"allocation_piece":
{ Args: { "p_cap": number,"p_exp_cur": string,"p_fund_cur": string,"p_left_orig": number,"p_left_pen": number,"p_rate": number,"p_unbounded": boolean }; Returns: {
              "fund_amount": number,"orig_used": number,"pen_part": number
            }[]
                           },
"annul_expenses":
{ Args: { "p_ids": (string)[] }; Returns: Json
                           },
"aplicar_retencion":
{ Args: { "p_simular"?: boolean }; Returns: {
              "aplicada": boolean,"categoria": string,"dias": number,"filas": number
            }[]
                           },
"apply_fund_templates":
{ Args: { "p_items": Json,"p_period": string }; Returns: Json
                           },
"apply_template_batch":
{ Args: { "p_items": Json,"p_key": string,"p_period_date": string }; Returns: Json
                           },
"archivos_de_eliminacion":
{ Args: { "p_id": string }; Returns: {
              "bucket": string,"path": string
            }[]
                           },
"atender_solicitud_datos":
{ Args: { "p_due"?: string,"p_id": string,"p_response"?: string,"p_status": string }; Returns: undefined
                           },
"bootstrap_catalog":
{ Args: { "hid": string }; Returns: undefined
                           },
"catalog_name":
{ Args: { "p_id": string,"p_kind": string }; Returns: string
                           },
"clone_event":
{ Args: { "p_key": string,"p_source": string,"p_values": Json }; Returns: string
                           },
"close_period":
{ Args: { "p_period": string }; Returns: undefined
                           },
"completar_limpieza":
{ Args: { "p_ids": (string)[] }; Returns: number
                           },
"copy_funds":
{ Args: { "p_items": Json,"p_source": string,"p_target": string }; Returns: Json
                           },
"count_changed":
{ Args: { "p_after": Json,"p_before": Json }; Returns: number
                           },
"crear_solicitud_datos":
{ Args: { "p_detail": string,"p_type": string }; Returns: string
                           },
"create_catalog_item":
{ Args: { "p_kind": string,"p_siblings"?: (string)[],"p_values": Json }; Returns: string
                           },
"create_expense":
{ Args: { "p": Json,"p_key": string }; Returns: Json
                           },
"cuenta_activa":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"current_household_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"dashboard_analisis":
{ Args: { "p_desde": string,"p_hasta": string }; Returns: Json
                           },
"dashboard_panel":
{ Args: { "p_ambito"?: string,"p_categoria"?: (string)[],"p_desde": string,"p_dia"?: string,"p_hasta": string,"p_medio"?: string,"p_prev_desde": string,"p_prev_hasta": string,"p_subcategoria"?: (string)[],"p_tipo"?: string }; Returns: Json
                           },
"dashboard_usd":
{ Args: { "p_desde": string,"p_hasta": string,"p_hid": string,"p_periods": (string)[] }; Returns: Json
                           },
"delete_fund":
{ Args: { "p_destino"?: string,"p_dry_run"?: boolean,"p_fund": string }; Returns: Json
                           },
"desistir_solicitud_datos":
{ Args: { "p_id": string }; Returns: undefined
                           },
"eliminacion_habilitada":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"ensure_period":
{ Args: { "hid": string,"p_date": string }; Returns: string
                           },
"ensure_period_rpc":
{ Args: { "p_date": string }; Returns: {
              "closed_at": string | null,
"created_at": string,
"end_date": string,
"household_id": string,
"id": string,
"start_date": string,
"status": string
            }
                          SetofOptions: {
        from: "*"
        to: "budget_periods"
        isOneToOne: true
        isSetofReturn: false
      } },
"event_analytics":
{ Args: { "p_event": string }; Returns: {
              "amount": number,"dimension": string,"label": string,"quantity": number
            }[]
                           },
"expense_report":
{ Args: { "p_expense": string }; Returns: Json
                           },
"fallo_limpieza":
{ Args: { "p_error": string,"p_ids": (string)[] }; Returns: undefined
                           },
"finalizar_eliminacion_cuenta":
{ Args: { "p_id": string }; Returns: undefined
                           },
"finish_onboarding":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"firma_cobertura_descripcion":
{ Args: { "p_general": boolean,"p_payment": Json,"p_scope": Json }; Returns: Json
                           },
"fund_admits":
{ Args: { "p_ambito": string,"p_cat": string,"p_fund": string,"p_method": string,"p_sub": string }; Returns: boolean
                           },
"fund_admits_method":
{ Args: { "p_fund": string,"p_method": string }; Returns: boolean
                           },
"fund_admits_scope":
{ Args: { "p_ambito": string,"p_cat": string,"p_fund": string,"p_sub": string }; Returns: boolean
                           },
"fund_period_detail":
{ Args: { "hid": string }; Returns: Json
                           },
"grupo_descripcion_inicial":
{ Args: { "categoria": string,"subcategoria": string }; Returns: string
                           },
"hook_before_user_created":
{ Args: { "event": Json }; Returns: Json
                           },
"iniciar_eliminacion_cuenta":
{ Args: { "p_user": string }; Returns: string
                           },
"is_household_member":
{ Args: { "hid": string }; Returns: boolean
                           },
"is_household_owner":
{ Args: { "hid": string }; Returns: boolean
                           },
"is_valid_color":
{ Args: { "k": string }; Returns: boolean
                           },
"is_valid_icon":
{ Args: { "k": string }; Returns: boolean
                           },
"liberar_reservas_huerfanas":
{ Args: { "p_dias"?: number }; Returns: number
                           },
"link_event_expenses":
{ Args: { "p_commitment"?: string,"p_event"?: string,"p_ids": (string)[],"p_item"?: string,"p_replace"?: boolean }; Returns: number
                           },
"listar_comprobantes_historicos":
{ Args: Record<PropertyKey, never>; Returns: {
              "expense_id": string,"object_id": string,"path": string,"review_status": string
            }[]
                           },
"listar_cuarentena_pendiente":
{ Args: Record<PropertyKey, never>; Returns: {
              "bucket": string,"path": string
            }[]
                           },
"listar_limpieza":
{ Args: Record<PropertyKey, never>; Returns: {
              "id": string,"path": string
            }[]
                           },
"listar_subidas_abandonadas":
{ Args: { "p_horas"?: number }; Returns: {
              "bucket": string,"object_id": string,"path": string
            }[]
                           },
"mark_password_set":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"mis_intentos_validacion":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"kind": string
            }[]
                           },
"normalizar_descripcion":
{ Args: { "texto": string }; Returns: string
                           },
"normalize_conversion":
{ Args: { "p": Json }; Returns: Json
                           },
"objeto_validado":
{ Args: { "p_bucket": string,"p_name": string }; Returns: boolean
                           },
"open_consumption":
{ Args: { "hid": string }; Returns: Json
                           },
"period_valuation_rate":
{ Args: { "p_end": string,"p_start": string }; Returns: {
              "date_requested": string,"rate": number,"reference_date": string,"source": string
            }[]
                           },
"planning_summary":
{ Args: { "p_month": string }; Returns: Json
                           },
"preview_expense":
{ Args: { "p": Json }; Returns: Json
                           },
"preview_fund_change":
{ Args: { "p_args": Json,"p_kind": string }; Returns: Json
                           },
"purgar_datos_cuenta":
{ Args: { "p_id": string }; Returns: Json
                           },
"purgar_intentos_validacion":
{ Args: { "p_horas"?: number }; Returns: number
                           },
"quote_rate_on":
{ Args: { "p_date": string }; Returns: {
              "rate": number,"reference_date": string,"source": string
            }[]
                           },
"recalc_period":
{ Args: { "p_period": string }; Returns: undefined
                           },
"record_consent":
{ Args: { "p_doc_type"?: string,"p_doc_version"?: string,"p_granted": boolean,"p_purpose": string }; Returns: string
                           },
"registrar_exportacion":
{ Args: { "p_tipo": string }; Returns: undefined
                           },
"registrar_intento_validacion":
{ Args: { "p_kind": string,"p_max": number,"p_user": string,"p_ventana_seg"?: number }; Returns: {
              "permitido": boolean,"reintentar_seg": number,"usados": number
            }[]
                           },
"registrar_limpieza":
{ Args: { "p_demora_min"?: number,"p_paths": (string)[],"p_reason": string }; Returns: number
                           },
"reorder_catalog":
{ Args: { "p_ids": (string)[],"p_kind": string }; Returns: undefined
                           },
"reorder_funds":
{ Args: { "p_dry_run"?: boolean,"p_ids": (string)[] }; Returns: Json
                           },
"reorder_templates":
{ Args: { "p_ids": (string)[],"p_kind": string }; Returns: undefined
                           },
"restore_expenses":
{ Args: { "p_ids": (string)[] }; Returns: Json
                           },
"ruta_reservada":
{ Args: { "p_bucket": string,"p_name": string }; Returns: boolean
                           },
"save_expense_event":
{ Args: { "p": Json,"p_id"?: string,"p_key"?: string }; Returns: Json
                           },
"save_fund":
{ Args: { "p": Json,"p_dry_run"?: boolean }; Returns: Json
                           },
"save_fund_template":
{ Args: { "p": Json }; Returns: string
                           },
"save_onboarding":
{ Args: { "p": Json }; Returns: Json
                           },
"save_period_plan":
{ Args: { "p_month": string,"p_patch": Json }; Returns: Json
                           },
"set_avatar":
{ Args: { "p_path": string }; Returns: string
                           },
"set_expenses_status":
{ Args: { "p_annul": boolean,"p_ids": (string)[] }; Returns: Json
                           },
"set_fund_period_budget":
{ Args: { "p_amount": number,"p_dry_run"?: boolean,"p_fund": string,"p_period": string }; Returns: Json
                           },
"set_tour_status":
{ Args: { "p_status": string }; Returns: undefined
                           },
"storage_household":
{ Args: { "p_name": string }; Returns: string
                           },
"sugerencias_descripciones":
{ Args: { "p_busqueda"?: string,"p_contexto": Json,"p_tipo": string }; Returns: {
              "description": string,"frequency": number,"last_used": string
            }[]
                           },
"update_expense":
{ Args: { "p": Json,"p_id": string }; Returns: Json
                           },
"validate_conversion_reference":
{ Args: { "p": Json }; Returns: undefined
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
