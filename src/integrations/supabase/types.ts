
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
            "api_keys": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"key_hash": string,"key_prefix": string,"last_used_at": string | null,"name": string,"request_count": number,"revoked_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"key_hash": string,"key_prefix": string,"last_used_at"?: string | null,"name": string,"request_count"?: number,"revoked_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"key_hash"?: string,"key_prefix"?: string,"last_used_at"?: string | null,"name"?: string,"request_count"?: number,"revoked_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"blocked_keywords": {
                  Row: {
                    "category": string | null,"created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"keyword": string,"match_type": string,"notes": string | null,"severity": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"keyword": string,"match_type"?: string,"notes"?: string | null,"severity"?: string,"updated_at"?: string
                  }
                  Update: {
                    "category"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"keyword"?: string,"match_type"?: string,"notes"?: string | null,"severity"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"blocked_message_logs": {
                  Row: {
                    "created_at": string,"id": string,"matched_keywords": (string)[],"message_text": string,"origin": string,"recipients_count": number,"sender_name": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"matched_keywords"?: (string)[],"message_text": string,"origin"?: string,"recipients_count"?: number,"sender_name"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"matched_keywords"?: (string)[],"message_text"?: string,"origin"?: string,"recipients_count"?: number,"sender_name"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"contact_group_members": {
                  Row: {
                    "contact_id": string,"created_at": string,"group_id": string,"id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_id": string,"created_at"?: string,"group_id": string,"id"?: string
                  }
                  Update: {
                    "contact_id"?: string,"created_at"?: string,"group_id"?: string,"id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contact_group_members_contact_id_fkey"
      columns: ["contact_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contact_group_members_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "contact_groups"
      referencedColumns: ["id"]
    }
                  ]
                },"contact_groups": {
                  Row: {
                    "created_at": string,"description": string | null,"id": string,"name": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"name": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"description"?: string | null,"id"?: string,"name"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"contacts": {
                  Row: {
                    "created_at": string,"email": string | null,"id": string,"name": string,"phone": string,"updated_at": string,"user_id": string,"webhook_data": Json | null,"webhook_event_type": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email"?: string | null,"id"?: string,"name": string,"phone": string,"updated_at"?: string,"user_id": string,"webhook_data"?: Json | null,"webhook_event_type"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"email"?: string | null,"id"?: string,"name"?: string,"phone"?: string,"updated_at"?: string,"user_id"?: string,"webhook_data"?: Json | null,"webhook_event_type"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"credit_logs": {
                  Row: {
                    "balance": number,"change_amount": number | null,"change_reason": string | null,"created_at": string,"id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "balance": number,"change_amount"?: number | null,"change_reason"?: string | null,"created_at"?: string,"id"?: string,"user_id": string
                  }
                  Update: {
                    "balance"?: number,"change_amount"?: number | null,"change_reason"?: string | null,"created_at"?: string,"id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"data_deletion_requests": {
                  Row: {
                    "completed_at": string | null,"deletion_report": Json | null,"id": string,"reason": string | null,"requested_at": string,"review_notes": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string | null,"deletion_report"?: Json | null,"id"?: string,"reason"?: string | null,"requested_at"?: string,"review_notes"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string,"user_id": string
                  }
                  Update: {
                    "completed_at"?: string | null,"deletion_report"?: Json | null,"id"?: string,"reason"?: string | null,"requested_at"?: string,"review_notes"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"funnel_deliveries": {
                  Row: {
                    "contact_id": string | null,"created_at": string,"funnel_id": string,"id": string,"message_id": string | null,"node_id": string,"phone": string,"run_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_id"?: string | null,"created_at"?: string,"funnel_id": string,"id"?: string,"message_id"?: string | null,"node_id": string,"phone": string,"run_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "contact_id"?: string | null,"created_at"?: string,"funnel_id"?: string,"id"?: string,"message_id"?: string | null,"node_id"?: string,"phone"?: string,"run_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "funnel_deliveries_contact_id_fkey"
      columns: ["contact_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "funnel_deliveries_funnel_id_fkey"
      columns: ["funnel_id"]
isOneToOne: false
      referencedRelation: "funnels"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "funnel_deliveries_run_id_fkey"
      columns: ["run_id"]
isOneToOne: false
      referencedRelation: "funnel_runs"
      referencedColumns: ["id"]
    }
                  ]
                },"funnel_run_steps": {
                  Row: {
                    "created_at": string,"detail": string | null,"funnel_id": string,"id": string,"node_id": string,"node_type": string,"run_id": string,"sms_message_id": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"detail"?: string | null,"funnel_id": string,"id"?: string,"node_id": string,"node_type": string,"run_id": string,"sms_message_id"?: string | null,"status": string
                  }
                  Update: {
                    "created_at"?: string,"detail"?: string | null,"funnel_id"?: string,"id"?: string,"node_id"?: string,"node_type"?: string,"run_id"?: string,"sms_message_id"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "funnel_run_steps_funnel_id_fkey"
      columns: ["funnel_id"]
isOneToOne: false
      referencedRelation: "funnels"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "funnel_run_steps_run_id_fkey"
      columns: ["run_id"]
isOneToOne: false
      referencedRelation: "funnel_runs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "funnel_run_steps_sms_message_id_fkey"
      columns: ["sms_message_id"]
isOneToOne: false
      referencedRelation: "sms_messages"
      referencedColumns: ["id"]
    }
                  ]
                },"funnel_runs": {
                  Row: {
                    "attempts": number,"completed_at": string | null,"contact_id": string | null,"context": NonNullable<Json>,"current_node_id": string | null,"funnel_id": string,"id": string,"last_error": string | null,"next_run_at": string,"phone": string,"started_at": string,"status": string,"steps_taken": number,"submission_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"completed_at"?: string | null,"contact_id"?: string | null,"context"?: NonNullable<Json>,"current_node_id"?: string | null,"funnel_id": string,"id"?: string,"last_error"?: string | null,"next_run_at"?: string,"phone": string,"started_at"?: string,"status"?: string,"steps_taken"?: number,"submission_id"?: string | null,"user_id": string
                  }
                  Update: {
                    "attempts"?: number,"completed_at"?: string | null,"contact_id"?: string | null,"context"?: NonNullable<Json>,"current_node_id"?: string | null,"funnel_id"?: string,"id"?: string,"last_error"?: string | null,"next_run_at"?: string,"phone"?: string,"started_at"?: string,"status"?: string,"steps_taken"?: number,"submission_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "funnel_runs_contact_id_fkey"
      columns: ["contact_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "funnel_runs_funnel_id_fkey"
      columns: ["funnel_id"]
isOneToOne: false
      referencedRelation: "funnels"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "funnel_runs_submission_id_fkey"
      columns: ["submission_id"]
isOneToOne: false
      referencedRelation: "funnel_submissions"
      referencedColumns: ["id"]
    }
                  ]
                },"funnel_submissions": {
                  Row: {
                    "contact_id": string | null,"created_at": string,"data": NonNullable<Json>,"funnel_id": string,"id": string,"ip_hash": string | null,"session_id": string | null,"source": string,"user_agent": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_id"?: string | null,"created_at"?: string,"data"?: NonNullable<Json>,"funnel_id": string,"id"?: string,"ip_hash"?: string | null,"session_id"?: string | null,"source"?: string,"user_agent"?: string | null,"user_id": string
                  }
                  Update: {
                    "contact_id"?: string | null,"created_at"?: string,"data"?: NonNullable<Json>,"funnel_id"?: string,"id"?: string,"ip_hash"?: string | null,"session_id"?: string | null,"source"?: string,"user_agent"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "funnel_submissions_contact_id_fkey"
      columns: ["contact_id"]
isOneToOne: false
      referencedRelation: "contacts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "funnel_submissions_funnel_id_fkey"
      columns: ["funnel_id"]
isOneToOne: false
      referencedRelation: "funnels"
      referencedColumns: ["id"]
    }
                  ]
                },"funnels": {
                  Row: {
                    "active_weekdays": (number)[] | null,"allow_resend": boolean,"canvas": NonNullable<Json>,"canvas_direction": string,"contact_group_id": string | null,"created_at": string,"description": string | null,"ends_at": string | null,"entry_source": string,"form_banner_url": string | null,"form_brand": string | null,"form_description": string | null,"form_fields": NonNullable<Json>,"form_layout": string,"form_logo_url": string | null,"form_primary_color": string | null,"form_steps": NonNullable<Json>,"form_success_message": string | null,"form_theme": NonNullable<Json>,"form_title": string | null,"id": string,"max_submissions_per_session": number,"name": string,"send_window_end": string | null,"send_window_start": string | null,"sender_name": string | null,"slug": string,"starts_at": string | null,"status": string,"submission_window_minutes": number,"tracking": NonNullable<Json>,"updated_at": string,"user_id": string,"webhook_token": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active_weekdays"?: (number)[] | null,"allow_resend"?: boolean,"canvas"?: NonNullable<Json>,"canvas_direction"?: string,"contact_group_id"?: string | null,"created_at"?: string,"description"?: string | null,"ends_at"?: string | null,"entry_source"?: string,"form_banner_url"?: string | null,"form_brand"?: string | null,"form_description"?: string | null,"form_fields"?: NonNullable<Json>,"form_layout"?: string,"form_logo_url"?: string | null,"form_primary_color"?: string | null,"form_steps"?: NonNullable<Json>,"form_success_message"?: string | null,"form_theme"?: NonNullable<Json>,"form_title"?: string | null,"id"?: string,"max_submissions_per_session"?: number,"name": string,"send_window_end"?: string | null,"send_window_start"?: string | null,"sender_name"?: string | null,"slug": string,"starts_at"?: string | null,"status"?: string,"submission_window_minutes"?: number,"tracking"?: NonNullable<Json>,"updated_at"?: string,"user_id": string,"webhook_token"?: string | null
                  }
                  Update: {
                    "active_weekdays"?: (number)[] | null,"allow_resend"?: boolean,"canvas"?: NonNullable<Json>,"canvas_direction"?: string,"contact_group_id"?: string | null,"created_at"?: string,"description"?: string | null,"ends_at"?: string | null,"entry_source"?: string,"form_banner_url"?: string | null,"form_brand"?: string | null,"form_description"?: string | null,"form_fields"?: NonNullable<Json>,"form_layout"?: string,"form_logo_url"?: string | null,"form_primary_color"?: string | null,"form_steps"?: NonNullable<Json>,"form_success_message"?: string | null,"form_theme"?: NonNullable<Json>,"form_title"?: string | null,"id"?: string,"max_submissions_per_session"?: number,"name"?: string,"send_window_end"?: string | null,"send_window_start"?: string | null,"sender_name"?: string | null,"slug"?: string,"starts_at"?: string | null,"status"?: string,"submission_window_minutes"?: number,"tracking"?: NonNullable<Json>,"updated_at"?: string,"user_id"?: string,"webhook_token"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "funnels_contact_group_id_fkey"
      columns: ["contact_group_id"]
isOneToOne: false
      referencedRelation: "contact_groups"
      referencedColumns: ["id"]
    }
                  ]
                },"license_requests": {
                  Row: {
                    "contact_phone": string | null,"created_at": string,"granted_credits": number | null,"id": string,"note": string | null,"plan_id": string | null,"requested_credits": number | null,"review_notes": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_phone"?: string | null,"created_at"?: string,"granted_credits"?: number | null,"id"?: string,"note"?: string | null,"plan_id"?: string | null,"requested_credits"?: number | null,"review_notes"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string,"user_id": string
                  }
                  Update: {
                    "contact_phone"?: string | null,"created_at"?: string,"granted_credits"?: number | null,"id"?: string,"note"?: string | null,"plan_id"?: string | null,"requested_credits"?: number | null,"review_notes"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "license_requests_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "contact_groups": (string)[] | null,"created_at": string,"id": string,"is_scheduled": boolean | null,"message_text": string,"notification_type": string,"recipients": (string)[],"scheduled_at": string | null,"sender_name": string,"sent_at": string | null,"status": string | null,"title": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_groups"?: (string)[] | null,"created_at"?: string,"id"?: string,"is_scheduled"?: boolean | null,"message_text": string,"notification_type"?: string,"recipients": (string)[],"scheduled_at"?: string | null,"sender_name": string,"sent_at"?: string | null,"status"?: string | null,"title": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "contact_groups"?: (string)[] | null,"created_at"?: string,"id"?: string,"is_scheduled"?: boolean | null,"message_text"?: string,"notification_type"?: string,"recipients"?: (string)[],"scheduled_at"?: string | null,"sender_name"?: string,"sent_at"?: string | null,"status"?: string | null,"title"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"plans": {
                  Row: {
                    "billing_period": string,"created_at": string,"currency": string,"description": string | null,"features": (string)[],"id": string,"included_credits": number,"is_active": boolean,"is_public": boolean,"limits": NonNullable<Json>,"name": string,"price": number,"slug": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_period"?: string,"created_at"?: string,"currency"?: string,"description"?: string | null,"features"?: (string)[],"id"?: string,"included_credits"?: number,"is_active"?: boolean,"is_public"?: boolean,"limits"?: NonNullable<Json>,"name": string,"price"?: number,"slug": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "billing_period"?: string,"created_at"?: string,"currency"?: string,"description"?: string | null,"features"?: (string)[],"id"?: string,"included_credits"?: number,"is_active"?: boolean,"is_public"?: boolean,"limits"?: NonNullable<Json>,"name"?: string,"price"?: number,"slug"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "company_name": string | null,"created_at": string,"created_by": string | null,"full_name": string | null,"id": string,"is_active": boolean,"ombala_token": string | null,"permissions": (string)[],"phone": string | null,"staff_role": string | null,"updated_at": string,"user_id": string,"user_type": Database["public"]['Enums']["user_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "company_name"?: string | null,"created_at"?: string,"created_by"?: string | null,"full_name"?: string | null,"id"?: string,"is_active"?: boolean,"ombala_token"?: string | null,"permissions"?: (string)[],"phone"?: string | null,"staff_role"?: string | null,"updated_at"?: string,"user_id": string,"user_type"?: Database["public"]['Enums']["user_type"]
                  }
                  Update: {
                    "company_name"?: string | null,"created_at"?: string,"created_by"?: string | null,"full_name"?: string | null,"id"?: string,"is_active"?: boolean,"ombala_token"?: string | null,"permissions"?: (string)[],"phone"?: string | null,"staff_role"?: string | null,"updated_at"?: string,"user_id"?: string,"user_type"?: Database["public"]['Enums']["user_type"]
                  }
                  Relationships: [
                    
                  ]
                },"provider_credentials": {
                  Row: {
                    "account_sid": string | null,"auth_token": string | null,"created_at": string,"default_from": string | null,"id": string,"is_active": boolean,"messaging_service_sid": string | null,"provider": string,"updated_at": string,"updated_by": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_sid"?: string | null,"auth_token"?: string | null,"created_at"?: string,"default_from"?: string | null,"id"?: string,"is_active"?: boolean,"messaging_service_sid"?: string | null,"provider"?: string,"updated_at"?: string,"updated_by"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "account_sid"?: string | null,"auth_token"?: string | null,"created_at"?: string,"default_from"?: string | null,"id"?: string,"is_active"?: boolean,"messaging_service_sid"?: string | null,"provider"?: string,"updated_at"?: string,"updated_by"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"sms_messages": {
                  Row: {
                    "batch_id": string | null,"cost": number | null,"created_at": string,"delivery_rate": number | null,"error_message": string | null,"group_name": string | null,"id": string,"is_scheduled": boolean | null,"message_text": string,"notification_id": string | null,"ombala_message_id": string | null,"provider": string,"provider_message_id": string | null,"recipients": (string)[],"scheduled_at": string | null,"segments": number,"sender_name": string,"sent_at": string | null,"status": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id"?: string | null,"cost"?: number | null,"created_at"?: string,"delivery_rate"?: number | null,"error_message"?: string | null,"group_name"?: string | null,"id"?: string,"is_scheduled"?: boolean | null,"message_text": string,"notification_id"?: string | null,"ombala_message_id"?: string | null,"provider"?: string,"provider_message_id"?: string | null,"recipients": (string)[],"scheduled_at"?: string | null,"segments"?: number,"sender_name": string,"sent_at"?: string | null,"status"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "batch_id"?: string | null,"cost"?: number | null,"created_at"?: string,"delivery_rate"?: number | null,"error_message"?: string | null,"group_name"?: string | null,"id"?: string,"is_scheduled"?: boolean | null,"message_text"?: string,"notification_id"?: string | null,"ombala_message_id"?: string | null,"provider"?: string,"provider_message_id"?: string | null,"recipients"?: (string)[],"scheduled_at"?: string | null,"segments"?: number,"sender_name"?: string,"sent_at"?: string | null,"status"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sms_messages_notification_id_fkey"
      columns: ["notification_id"]
isOneToOne: false
      referencedRelation: "notifications"
      referencedColumns: ["id"]
    }
                  ]
                },"support_messages": {
                  Row: {
                    "author_id": string,"body": string,"created_at": string,"id": string,"is_staff": boolean,"ticket_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"body": string,"created_at"?: string,"id"?: string,"is_staff"?: boolean,"ticket_id": string
                  }
                  Update: {
                    "author_id"?: string,"body"?: string,"created_at"?: string,"id"?: string,"is_staff"?: boolean,"ticket_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "support_messages_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "support_tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"support_tickets": {
                  Row: {
                    "assigned_to": string | null,"category": string,"closed_at": string | null,"created_at": string,"id": string,"last_reply_at": string,"priority": string,"status": string,"subject": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_to"?: string | null,"category"?: string,"closed_at"?: string | null,"created_at"?: string,"id"?: string,"last_reply_at"?: string,"priority"?: string,"status"?: string,"subject": string,"user_id": string
                  }
                  Update: {
                    "assigned_to"?: string | null,"category"?: string,"closed_at"?: string | null,"created_at"?: string,"id"?: string,"last_reply_at"?: string,"priority"?: string,"status"?: string,"subject"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"system_settings": {
                  Row: {
                    "brand_accent_color": string,"brand_favicon_url": string | null,"brand_logo_url": string | null,"brand_name": string,"brand_primary_color": string,"brand_slogan": string,"default_country_code": string,"default_provider": string,"enforce_credits": boolean,"id": boolean,"keyword_blocking_enabled": boolean,"require_sender_approval": boolean,"support_email": string | null,"support_phone": string | null,"timezone_offset_minutes": number,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "brand_accent_color"?: string,"brand_favicon_url"?: string | null,"brand_logo_url"?: string | null,"brand_name"?: string,"brand_primary_color"?: string,"brand_slogan"?: string,"default_country_code"?: string,"default_provider"?: string,"enforce_credits"?: boolean,"id"?: boolean,"keyword_blocking_enabled"?: boolean,"require_sender_approval"?: boolean,"support_email"?: string | null,"support_phone"?: string | null,"timezone_offset_minutes"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "brand_accent_color"?: string,"brand_favicon_url"?: string | null,"brand_logo_url"?: string | null,"brand_name"?: string,"brand_primary_color"?: string,"brand_slogan"?: string,"default_country_code"?: string,"default_provider"?: string,"enforce_credits"?: boolean,"id"?: boolean,"keyword_blocking_enabled"?: boolean,"require_sender_approval"?: boolean,"support_email"?: string | null,"support_phone"?: string | null,"timezone_offset_minutes"?: number,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"tenant_credits": {
                  Row: {
                    "balance": number,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "balance"?: number,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "balance"?: number,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"tenant_subscriptions": {
                  Row: {
                    "created_at": string,"expires_at": string | null,"granted_by": string | null,"id": string,"notes": string | null,"plan_id": string | null,"started_at": string,"status": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at"?: string | null,"granted_by"?: string | null,"id"?: string,"notes"?: string | null,"plan_id"?: string | null,"started_at"?: string,"status"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string | null,"granted_by"?: string | null,"id"?: string,"notes"?: string | null,"plan_id"?: string | null,"started_at"?: string,"status"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tenant_subscriptions_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["id"]
    }
                  ]
                },"user_senders": {
                  Row: {
                    "created_at": string,"id": string,"is_default": boolean,"is_system_default": boolean,"justification": string | null,"ombala_sender_id": string | null,"phone_number": string | null,"provider_sender_id": string | null,"review_notes": string | null,"reviewed_at": string | null,"reviewed_by": string | null,"sender_name": string,"status": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_default"?: boolean,"is_system_default"?: boolean,"justification"?: string | null,"ombala_sender_id"?: string | null,"phone_number"?: string | null,"provider_sender_id"?: string | null,"review_notes"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"sender_name": string,"status"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_default"?: boolean,"is_system_default"?: boolean,"justification"?: string | null,"ombala_sender_id"?: string | null,"phone_number"?: string | null,"provider_sender_id"?: string | null,"review_notes"?: string | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"sender_name"?: string,"status"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"webhook_groups": {
                  Row: {
                    "contact_group_id": string | null,"created_at": string,"id": string,"webhook_template_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_group_id"?: string | null,"created_at"?: string,"id"?: string,"webhook_template_id"?: string | null
                  }
                  Update: {
                    "contact_group_id"?: string | null,"created_at"?: string,"id"?: string,"webhook_template_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "webhook_groups_contact_group_id_fkey"
      columns: ["contact_group_id"]
isOneToOne: false
      referencedRelation: "contact_groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "webhook_groups_webhook_template_id_fkey"
      columns: ["webhook_template_id"]
isOneToOne: false
      referencedRelation: "webhook_templates"
      referencedColumns: ["id"]
    }
                  ]
                },"webhook_payloads": {
                  Row: {
                    "funnel_id": string | null,"id": string,"payload": NonNullable<Json>,"received_at": string,"source": string | null,"user_id": string,"webhook_template_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "funnel_id"?: string | null,"id"?: string,"payload": NonNullable<Json>,"received_at"?: string,"source"?: string | null,"user_id": string,"webhook_template_id"?: string | null
                  }
                  Update: {
                    "funnel_id"?: string | null,"id"?: string,"payload"?: NonNullable<Json>,"received_at"?: string,"source"?: string | null,"user_id"?: string,"webhook_template_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "webhook_payloads_funnel_id_fkey"
      columns: ["funnel_id"]
isOneToOne: false
      referencedRelation: "funnels"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "webhook_payloads_webhook_template_id_fkey"
      columns: ["webhook_template_id"]
isOneToOne: false
      referencedRelation: "webhook_templates"
      referencedColumns: ["id"]
    }
                  ]
                },"webhook_templates": {
                  Row: {
                    "created_at": string,"error_count": number,"id": string,"is_active": boolean,"last_triggered": string | null,"message_template": string,"name": string,"sender_name": string,"success_count": number,"type": string,"updated_at": string,"user_id": string,"webhook_url": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"error_count"?: number,"id"?: string,"is_active"?: boolean,"last_triggered"?: string | null,"message_template": string,"name": string,"sender_name": string,"success_count"?: number,"type": string,"updated_at"?: string,"user_id": string,"webhook_url": string
                  }
                  Update: {
                    "created_at"?: string,"error_count"?: number,"id"?: string,"is_active"?: boolean,"last_triggered"?: string | null,"message_template"?: string,"name"?: string,"sender_name"?: string,"success_count"?: number,"type"?: string,"updated_at"?: string,"user_id"?: string,"webhook_url"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "admin_adjust_credits":
{ Args: { "p_amount": number,"p_reason"?: string,"p_user_id": string }; Returns: number
                           },
"admin_configure_user_profile":
{ Args: { "p_company_name"?: string,"p_full_name": string,"p_phone"?: string,"p_user_type"?: string,"target_user_id": string }; Returns: {
              "company_name": string | null,
"created_at": string,
"created_by": string | null,
"full_name": string | null,
"id": string,
"is_active": boolean,
"ombala_token": string | null,
"permissions": (string)[],
"phone": string | null,
"staff_role": string | null,
"updated_at": string,
"user_id": string,
"user_type": Database["public"]['Enums']["user_type"]
            }
                          SetofOptions: {
        from: "*"
        to: "profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_create_own_sender":
{ Args: { "p_notes"?: string,"p_phone_number"?: string,"p_sender_name": string }; Returns: {
              "created_at": string,
"id": string,
"is_default": boolean,
"is_system_default": boolean,
"justification": string | null,
"ombala_sender_id": string | null,
"phone_number": string | null,
"provider_sender_id": string | null,
"review_notes": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"sender_name": string,
"status": string,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "user_senders"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_create_sender":
{ Args: { "p_phone_number"?: string,"p_review_notes"?: string,"p_sender_name": string,"p_status"?: string,"p_user_id": string }; Returns: {
              "created_at": string,
"id": string,
"is_default": boolean,
"is_system_default": boolean,
"justification": string | null,
"ombala_sender_id": string | null,
"phone_number": string | null,
"provider_sender_id": string | null,
"review_notes": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"sender_name": string,
"status": string,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "user_senders"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_get_user_detail":
{ Args: { "p_user_id": string }; Returns: Json
                           },
"admin_list_api_keys":
{ Args: Record<PropertyKey, never>; Returns: {
              "ativa": boolean,"criada_em": string,"dono": string,"empresa": string,"id": string,"mensagens_api": number,"nome": string,"prefixo": string,"ultimo_uso": string,"user_id": string
            }[]
                           },
"admin_list_deletion_requests":
{ Args: Record<PropertyKey, never>; Returns: {
              "completed_at": string,"deletion_report": Json,"id": string,"owner_company": string,"owner_email": string,"owner_name": string,"reason": string,"requested_at": string,"review_notes": string,"reviewed_at": string,"status": string,"user_id": string
            }[]
                           },
"admin_list_license_requests":
{ Args: Record<PropertyKey, never>; Returns: {
              "contact_phone": string,"created_at": string,"granted_credits": number,"id": string,"note": string,"owner_balance": number,"owner_company": string,"owner_email": string,"owner_name": string,"plan_id": string,"plan_name": string,"requested_credits": number,"review_notes": string,"reviewed_at": string,"status": string,"user_id": string
            }[]
                           },
"admin_list_senders":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"id": string,"is_default": boolean,"is_system_default": boolean,"justification": string,"owner_company": string,"owner_name": string,"owner_type": Database["public"]['Enums']["user_type"],"phone_number": string,"review_notes": string,"reviewed_at": string,"sender_name": string,"status": string,"user_id": string
            }[]
                           },
"admin_list_staff":
{ Args: Record<PropertyKey, never>; Returns: {
              "company_name": string,"created_at": string,"full_name": string,"is_active": boolean,"open_tickets": number,"permissions": (string)[],"phone": string,"staff_role": string,"user_id": string,"user_type": Database["public"]['Enums']["user_type"]
            }[]
                           },
"admin_list_staff_candidates":
{ Args: Record<PropertyKey, never>; Returns: {
              "company_name": string,"created_at": string,"full_name": string,"user_id": string
            }[]
                           },
"admin_list_tenants":
{ Args: Record<PropertyKey, never>; Returns: {
              "approved_senders": number,"company_name": string,"created_at": string,"credit_balance": number,"full_name": string,"is_active": boolean,"messages_sent": number,"pending_senders": number,"phone": string,"user_id": string,"user_type": Database["public"]['Enums']["user_type"]
            }[]
                           },
"admin_review_deletion_request":
{ Args: { "p_request_id": string,"p_review_notes"?: string,"p_status": string }; Returns: {
              "completed_at": string | null,
"deletion_report": Json | null,
"id": string,
"reason": string | null,
"requested_at": string,
"review_notes": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"status": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "data_deletion_requests"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_review_license_request":
{ Args: { "p_expires_at"?: string,"p_granted_credits"?: number,"p_request_id": string,"p_review_notes"?: string,"p_status": string }; Returns: {
              "contact_phone": string | null,
"created_at": string,
"granted_credits": number | null,
"id": string,
"note": string | null,
"plan_id": string | null,
"requested_credits": number | null,
"review_notes": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"status": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "license_requests"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_review_sender":
{ Args: { "p_phone_number"?: string,"p_review_notes"?: string,"p_sender_id": string,"p_status": string }; Returns: {
              "created_at": string,
"id": string,
"is_default": boolean,
"is_system_default": boolean,
"justification": string | null,
"ombala_sender_id": string | null,
"phone_number": string | null,
"provider_sender_id": string | null,
"review_notes": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"sender_name": string,
"status": string,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "user_senders"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_set_staff_role":
{ Args: { "p_permissions"?: (string)[],"p_staff_role": string,"p_user_id": string }; Returns: {
              "company_name": string | null,
"created_at": string,
"created_by": string | null,
"full_name": string | null,
"id": string,
"is_active": boolean,
"ombala_token": string | null,
"permissions": (string)[],
"phone": string | null,
"staff_role": string | null,
"updated_at": string,
"user_id": string,
"user_type": Database["public"]['Enums']["user_type"]
            }
                          SetofOptions: {
        from: "*"
        to: "profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_set_system_default_sender":
{ Args: { "p_enabled"?: boolean,"p_sender_id": string }; Returns: boolean
                           },
"admin_setup_staff_member":
{ Args: { "p_full_name": string,"p_permissions"?: (string)[],"p_phone": string,"p_staff_role": string,"p_user_id": string }; Returns: {
              "company_name": string | null,
"created_at": string,
"created_by": string | null,
"full_name": string | null,
"id": string,
"is_active": boolean,
"ombala_token": string | null,
"permissions": (string)[],
"phone": string | null,
"staff_role": string | null,
"updated_at": string,
"user_id": string,
"user_type": Database["public"]['Enums']["user_type"]
            }
                          SetofOptions: {
        from: "*"
        to: "profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_staff_activity":
{ Args: { "p_days"?: number,"p_limit"?: number,"p_user_id"?: string }; Returns: {
              "acao": string,"ator": string,"ator_id": string,"detalhe": string,"funcao": string,"quando": string,"remetente": string
            }[]
                           },
"assign_support_ticket":
{ Args: { "p_assignee_id": string,"p_ticket_id": string }; Returns: undefined
                           },
"cancel_data_deletion":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"cancel_funnel_runs":
{ Args: { "p_funnel_id": string }; Returns: number
                           },
"check_message_keywords":
{ Args: { "p_message": string }; Returns: Json
                           },
"check_user_role":
{ Args: { "required_role": string,"user_uuid": string }; Returns: boolean
                           },
"claim_funnel_run":
{ Args: { "p_lease_seconds"?: number,"p_run_id": string }; Returns: boolean
                           },
"compact_text":
{ Args: { "p_text": string }; Returns: string
                           },
"contact_exists_for_user":
{ Args: { "p_phone": string,"p_user_id": string }; Returns: boolean
                           },
"count_recent_submissions":
{ Args: { "p_funnel_id": string,"p_ip_hash": string,"p_session_id": string,"p_window_minutes": number }; Returns: number
                           },
"create_api_key":
{ Args: { "p_name": string }; Returns: Json
                           },
"create_funnel":
{ Args: { "p_description"?: string,"p_name": string }; Returns: {
              "active_weekdays": (number)[] | null,
"allow_resend": boolean,
"canvas": NonNullable<Json>,
"canvas_direction": string,
"contact_group_id": string | null,
"created_at": string,
"description": string | null,
"ends_at": string | null,
"entry_source": string,
"form_banner_url": string | null,
"form_brand": string | null,
"form_description": string | null,
"form_fields": NonNullable<Json>,
"form_layout": string,
"form_logo_url": string | null,
"form_primary_color": string | null,
"form_steps": NonNullable<Json>,
"form_success_message": string | null,
"form_theme": NonNullable<Json>,
"form_title": string | null,
"id": string,
"max_submissions_per_session": number,
"name": string,
"send_window_end": string | null,
"send_window_start": string | null,
"sender_name": string | null,
"slug": string,
"starts_at": string | null,
"status": string,
"submission_window_minutes": number,
"tracking": NonNullable<Json>,
"updated_at": string,
"user_id": string,
"webhook_token": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "funnels"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_group_from_contacts":
{ Args: { "p_contact_ids": (string)[],"p_name": string }; Returns: Json
                           },
"debit_credits":
{ Args: { "p_amount": number,"p_reason"?: string,"p_user_id": string }; Returns: Json
                           },
"default_permissions":
{ Args: { "p_role": string }; Returns: (string)[]
                           },
"delete_contacts_bulk":
{ Args: { "p_contact_ids": (string)[] }; Returns: number
                           },
"effective_permissions":
{ Args: { "p_user_id": string }; Returns: (string)[]
                           },
"ensure_funnel_group":
{ Args: { "p_funnel_id": string }; Returns: string
                           },
"flatten_jsonb":
{ Args: { "p_data": Json,"p_prefix"?: string }; Returns: {
              "path": string,"value": string,"value_type": string
            }[]
                           },
"funnel_already_served":
{ Args: { "p_funnel_id": string,"p_phone": string }; Returns: boolean
                           },
"funnel_contact_exists":
{ Args: { "p_phone": string,"p_slug": string }; Returns: Json
                           },
"get_brand_settings":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_credit_balance":
{ Args: { "p_user_id"?: string }; Returns: number
                           },
"get_funnel_delivery_stats":
{ Args: { "p_funnel_id": string }; Returns: {
              "entregues": number,"node_id": string,"ultimo": string
            }[]
                           },
"get_funnel_stats":
{ Args: { "p_funnel_id": string }; Returns: Json
                           },
"get_funnel_variables":
{ Args: { "p_funnel_id": string }; Returns: {
              "occurrences": number,"sample_value": string,"value_type": string,"variable": string
            }[]
                           },
"get_last_webhook_payload":
{ Args: { "p_template_id": string }; Returns: Json
                           },
"get_my_plan":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_personal_data_summary":
{ Args: { "p_user_id"?: string }; Returns: Json
                           },
"get_provider_credentials":
{ Args: { "p_scope"?: string }; Returns: Json
                           },
"get_public_funnel":
{ Args: { "p_slug": string }; Returns: Json
                           },
"get_usable_senders":
{ Args: Record<PropertyKey, never>; Returns: {
              "id": string,"is_default": boolean,"is_system_default": boolean,"owned": boolean,"phone_number": string,"sender_name": string
            }[]
                           },
"get_webhook_variables":
{ Args: { "p_template_id": string }; Returns: {
              "occurrences": number,"sample_value": string,"value_type": string,"variable": string
            }[]
                           },
"has_permission":
{ Args: { "p_permission": string }; Returns: boolean
                           },
"has_super_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"has_usable_provider":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"increment_webhook_error":
{ Args: { "template_id": string }; Returns: boolean
                           },
"increment_webhook_success":
{ Args: { "template_id": string }; Returns: boolean
                           },
"list_support_tickets":
{ Args: Record<PropertyKey, never>; Returns: {
              "assigned_name": string,"assigned_to": string,"assigned_to_me": boolean,"category": string,"created_at": string,"id": string,"is_mine": boolean,"last_message": string,"last_reply_at": string,"message_count": number,"owner_company": string,"owner_email": string,"owner_name": string,"priority": string,"status": string,"subject": string,"user_id": string
            }[]
                           },
"list_ticket_messages":
{ Args: { "p_ticket_id": string }; Returns: {
              "author_id": string,"author_name": string,"author_role": string,"body": string,"created_at": string,"id": string,"is_staff": boolean,"ticket_id": string
            }[]
                           },
"log_blocked_message":
{ Args: { "p_matched": (string)[],"p_message_text": string,"p_origin"?: string,"p_recipients_count": number,"p_sender_name": string,"p_user_id": string }; Returns: string
                           },
"normalize_text":
{ Args: { "p_text": string }; Returns: string
                           },
"open_support_ticket":
{ Args: { "p_body": string,"p_category"?: string,"p_priority"?: string,"p_subject": string }; Returns: {
              "assigned_to": string | null,
"category": string,
"closed_at": string | null,
"created_at": string,
"id": string,
"last_reply_at": string,
"priority": string,
"status": string,
"subject": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "support_tickets"
        isOneToOne: true
        isSetofReturn: false
      } } |
{ Args: { "p_body": string,"p_category"?: string,"p_priority"?: string,"p_subject": string,"p_target_user_id"?: string }; Returns: {
              "assigned_to": string | null,
"category": string,
"closed_at": string | null,
"created_at": string,
"id": string,
"last_reply_at": string,
"priority": string,
"status": string,
"subject": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "support_tickets"
        isOneToOne: true
        isSetofReturn: false
      } },
"process_webhook_event":
{ Args: { "p_contact_email"?: string,"p_contact_name": string,"p_contact_phone": string,"p_event_data": Json,"p_template_id": string }; Returns: Json
                           },
"record_funnel_payload":
{ Args: { "p_funnel_id": string,"p_payload": Json,"p_source"?: string }; Returns: string
                           },
"record_webhook_payload":
{ Args: { "p_payload": Json,"p_source"?: string,"p_template_id": string }; Returns: string
                           },
"refund_credits":
{ Args: { "p_amount": number,"p_reason"?: string,"p_user_id": string }; Returns: number
                           },
"regex_escape":
{ Args: { "p_text": string }; Returns: string
                           },
"reply_support_ticket":
{ Args: { "p_body": string,"p_new_status"?: string,"p_ticket_id": string }; Returns: {
              "author_id": string,
"body": string,
"created_at": string,
"id": string,
"is_staff": boolean,
"ticket_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "support_messages"
        isOneToOne: true
        isSetofReturn: false
      } },
"request_data_deletion":
{ Args: { "p_reason"?: string }; Returns: {
              "completed_at": string | null,
"deletion_report": Json | null,
"id": string,
"reason": string | null,
"requested_at": string,
"review_notes": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"status": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "data_deletion_requests"
        isOneToOne: true
        isSetofReturn: false
      } },
"request_license":
{ Args: { "p_contact_phone"?: string,"p_note"?: string,"p_plan_id"?: string,"p_requested_credits"?: number }; Returns: {
              "contact_phone": string | null,
"created_at": string,
"granted_credits": number | null,
"id": string,
"note": string | null,
"plan_id": string | null,
"requested_credits": number | null,
"review_notes": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"status": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "license_requests"
        isOneToOne: true
        isSetofReturn: false
      } },
"request_sender":
{ Args: { "p_justification"?: string,"p_phone_number"?: string,"p_sender_name": string }; Returns: {
              "created_at": string,
"id": string,
"is_default": boolean,
"is_system_default": boolean,
"justification": string | null,
"ombala_sender_id": string | null,
"phone_number": string | null,
"provider_sender_id": string | null,
"review_notes": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"sender_name": string,
"status": string,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "user_senders"
        isOneToOne: true
        isSetofReturn: false
      } },
"resolve_api_key":
{ Args: { "p_key": string }; Returns: Json
                           },
"resolve_funnel_by_token":
{ Args: { "p_token": string }; Returns: {
              "active_weekdays": (number)[] | null,
"allow_resend": boolean,
"canvas": NonNullable<Json>,
"canvas_direction": string,
"contact_group_id": string | null,
"created_at": string,
"description": string | null,
"ends_at": string | null,
"entry_source": string,
"form_banner_url": string | null,
"form_brand": string | null,
"form_description": string | null,
"form_fields": NonNullable<Json>,
"form_layout": string,
"form_logo_url": string | null,
"form_primary_color": string | null,
"form_steps": NonNullable<Json>,
"form_success_message": string | null,
"form_theme": NonNullable<Json>,
"form_title": string | null,
"id": string,
"max_submissions_per_session": number,
"name": string,
"send_window_end": string | null,
"send_window_start": string | null,
"sender_name": string | null,
"slug": string,
"starts_at": string | null,
"status": string,
"submission_window_minutes": number,
"tracking": NonNullable<Json>,
"updated_at": string,
"user_id": string,
"webhook_token": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "funnels"
        isOneToOne: true
        isSetofReturn: false
      } },
"resolve_provider_credentials":
{ Args: { "p_user_id": string }; Returns: {
              "account_sid": string | null,
"auth_token": string | null,
"created_at": string,
"default_from": string | null,
"id": string,
"is_active": boolean,
"messaging_service_sid": string | null,
"provider": string,
"updated_at": string,
"updated_by": string | null,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "provider_credentials"
        isOneToOne: true
        isSetofReturn: false
      } },
"resolve_sender":
{ Args: { "p_sender_name": string,"p_user_id": string }; Returns: {
              "created_at": string,
"id": string,
"is_default": boolean,
"is_system_default": boolean,
"justification": string | null,
"ombala_sender_id": string | null,
"phone_number": string | null,
"provider_sender_id": string | null,
"review_notes": string | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"sender_name": string,
"status": string,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "user_senders"
        isOneToOne: true
        isSetofReturn: false
      } },
"rotate_funnel_webhook_token":
{ Args: { "p_funnel_id": string }; Returns: string
                           },
"save_provider_credentials":
{ Args: { "p_account_sid": string,"p_auth_token"?: string,"p_default_from"?: string,"p_is_active"?: boolean,"p_messaging_service_sid"?: string,"p_scope"?: string }; Returns: Json
                           },
"set_default_sender":
{ Args: { "p_sender_id": string }; Returns: boolean
                           },
"slugify":
{ Args: { "p_text": string }; Returns: string
                           },
"telefone_nacional":
{ Args: { "p_phone": string }; Returns: string
                           },
"unaccent":
{ Args: { "": string }; Returns: string
                           }
          }
          Enums: {
            "user_type": "super_admin"|"admin"|"user"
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
            "user_type": ["super_admin", "admin", "user"]
          }
        }
} as const
