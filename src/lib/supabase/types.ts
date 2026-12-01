export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      audit_log: {
        Row: {
          action: string
          created_at: string
          entity: string
          entity_id: string | null
          id: string
          ip_address: unknown
          new_data: Json | null
          old_data: Json | null
          profile_id: string | null
          venue_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          entity: string
          entity_id?: string | null
          id?: string
          ip_address?: unknown
          new_data?: Json | null
          old_data?: Json | null
          profile_id?: string | null
          venue_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity?: string
          entity_id?: string | null
          id?: string
          ip_address?: unknown
          new_data?: Json | null
          old_data?: Json | null
          profile_id?: string | null
          venue_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_log_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      blocked_phones: {
        Row: {
          created_at: string
          id: string
          phone: string
          venue_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          phone: string
          venue_id: string
        }
        Update: {
          created_at?: string
          id?: string
          phone?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "blocked_phones_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      bookings: {
        Row: {
          amount_paid: number
          class_id: string | null
          cancel_token: string | null
          court_id: string
          created_at: string
          created_by?: string | null
          extras_in_deposit?: boolean
          extras_total?: number
          paid_at?: string | null
          paid_by?: string | null
          paid_method?: string | null
          customer_name: string | null
          customer_phone: string | null
          deposit_amount: number | null
          hold_expires_at: string | null
          id: string
          kind: Database["public"]["Enums"]["booking_kind"]
          mp_order_id: string | null
          payment_status: Database["public"]["Enums"]["payment_status"]
          period: unknown
          price_total: number | null
          recurring_id: string | null
          source: Database["public"]["Enums"]["booking_source"]
          status: Database["public"]["Enums"]["booking_status"]
          updated_at: string
          venue_id: string
        }
        Insert: {
          amount_paid?: number
          class_id?: string | null
          cancel_token?: string | null
          court_id: string
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          deposit_amount?: number | null
          hold_expires_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["booking_kind"]
          mp_order_id?: string | null
          payment_status?: Database["public"]["Enums"]["payment_status"]
          period: unknown
          price_total?: number | null
          recurring_id?: string | null
          source?: Database["public"]["Enums"]["booking_source"]
          status?: Database["public"]["Enums"]["booking_status"]
          updated_at?: string
          venue_id: string
        }
        Update: {
          amount_paid?: number
          class_id?: string | null
          cancel_token?: string | null
          court_id?: string
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          deposit_amount?: number | null
          hold_expires_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["booking_kind"]
          mp_order_id?: string | null
          payment_status?: Database["public"]["Enums"]["payment_status"]
          period?: unknown
          price_total?: number | null
          recurring_id?: string | null
          source?: Database["public"]["Enums"]["booking_source"]
          status?: Database["public"]["Enums"]["booking_status"]
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bookings_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_recurring_id_fkey"
            columns: ["recurring_id"]
            isOneToOne: false
            referencedRelation: "recurring_bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      court_hours: {
        Row: {
          close_time: string
          court_id: string
          created_at: string
          id: string
          open_time: string
          updated_at: string
          weekday: number
        }
        Insert: {
          close_time: string
          court_id: string
          created_at?: string
          id?: string
          open_time: string
          updated_at?: string
          weekday: number
        }
        Update: {
          close_time?: string
          court_id?: string
          created_at?: string
          id?: string
          open_time?: string
          updated_at?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "court_hours_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
        ]
      }
      court_prices: {
        Row: {
          court_id: string
          created_at: string
          from_time: string
          id: string
          price: number
          to_time: string
          updated_at: string
          weekday: number
        }
        Insert: {
          court_id: string
          created_at?: string
          from_time: string
          id?: string
          price: number
          to_time: string
          updated_at?: string
          weekday: number
        }
        Update: {
          court_id?: string
          created_at?: string
          from_time?: string
          id?: string
          price?: number
          to_time?: string
          updated_at?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "court_prices_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
        ]
      }
      courts: {
        Row: {
          active: boolean
          covered: boolean
          created_at: string
          format: string | null
          has_locker_room: boolean
          id: string
          lit: boolean
          name: string
          notes: string | null
          slot_minutes: number
          sport_id: string
          surface: string | null
          updated_at: string
          venue_id: string
        }
        Insert: {
          active?: boolean
          covered?: boolean
          created_at?: string
          format?: string | null
          has_locker_room?: boolean
          id?: string
          lit?: boolean
          name: string
          notes?: string | null
          slot_minutes: number
          sport_id: string
          surface?: string | null
          updated_at?: string
          venue_id: string
        }
        Update: {
          active?: boolean
          covered?: boolean
          created_at?: string
          format?: string | null
          has_locker_room?: boolean
          id?: string
          lit?: boolean
          name?: string
          notes?: string | null
          slot_minutes?: number
          sport_id?: string
          surface?: string | null
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "courts_sport_id_fkey"
            columns: ["sport_id"]
            isOneToOne: false
            referencedRelation: "sports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "courts_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      localities: {
        Row: {
          created_at: string
          id: string
          lat: number
          lng: number
          name: string
          slug: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          lat: number
          lng: number
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          lat?: number
          lng?: number
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      mp_accounts: {
        Row: {
          access_token_enc: string
          created_at: string
          expires_at: string
          id: string
          mp_email: string | null
          mp_user_id: string
          refresh_token_enc: string
          updated_at: string
          venue_id: string
        }
        Insert: {
          access_token_enc: string
          created_at?: string
          expires_at: string
          id?: string
          mp_email?: string | null
          mp_user_id: string
          refresh_token_enc: string
          updated_at?: string
          venue_id: string
        }
        Update: {
          access_token_enc?: string
          created_at?: string
          expires_at?: string
          id?: string
          mp_email?: string | null
          mp_user_id?: string
          refresh_token_enc?: string
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mp_accounts_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: true
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_outbox: {
        Row: {
          attempts: number
          created_at: string
          id: string
          next_attempt_at: string
          payload: Json
          status: Database["public"]["Enums"]["notification_status"]
          type: string
          updated_at: string
          venue_id: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          id?: string
          next_attempt_at?: string
          payload?: Json
          status?: Database["public"]["Enums"]["notification_status"]
          type: string
          updated_at?: string
          venue_id: string
        }
        Update: {
          attempts?: number
          created_at?: string
          id?: string
          next_attempt_at?: string
          payload?: Json
          status?: Database["public"]["Enums"]["notification_status"]
          type?: string
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_outbox_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          booking_id: string
          created_at: string
          currency: string
          id: string
          mp_order_id: string | null
          mp_payment_id: string
          platform_fee: number
          raw: Json
          status: string
          type: Database["public"]["Enums"]["payment_type"]
          updated_at: string
        }
        Insert: {
          amount: number
          booking_id: string
          created_at?: string
          currency?: string
          id?: string
          mp_order_id?: string | null
          mp_payment_id: string
          platform_fee?: number
          raw?: Json
          status: string
          type: Database["public"]["Enums"]["payment_type"]
          updated_at?: string
        }
        Update: {
          amount?: number
          booking_id?: string
          created_at?: string
          currency?: string
          id?: string
          mp_order_id?: string | null
          mp_payment_id?: string
          platform_fee?: number
          raw?: Json
          status?: string
          type?: Database["public"]["Enums"]["payment_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["user_role"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          id: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["user_role"]
          updated_at?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          profile_id: string
          updated_at: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          profile_id: string
          updated_at?: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          profile_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_bookings: {
        Row: {
          active: boolean
          court_id: string
          created_at: string
          customer_name: string
          customer_phone: string
          id: string
          start_time: string
          updated_at: string
          weekday: number
        }
        Insert: {
          active?: boolean
          court_id: string
          created_at?: string
          customer_name: string
          customer_phone: string
          id?: string
          start_time: string
          updated_at?: string
          weekday: number
        }
        Update: {
          active?: boolean
          court_id?: string
          created_at?: string
          customer_name?: string
          customer_phone?: string
          id?: string
          start_time?: string
          updated_at?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "recurring_bookings_court_id_fkey"
            columns: ["court_id"]
            isOneToOne: false
            referencedRelation: "courts"
            referencedColumns: ["id"]
          },
        ]
      }
      sports: {
        Row: {
          created_at: string
          default_slot_minutes: number
          id: string
          name: string
          slug: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          default_slot_minutes: number
          id?: string
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          default_slot_minutes?: number
          id?: string
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      venues: {
        Row: {
          address: string
          allow_full_payment: boolean
          allow_pay_at_venue: boolean
          billing_hidden: boolean
          cancel_limit_hours: number
          club_slug: string | null
          extras_payment?: string
          cover_path: string | null
          created_at: string
          deposit_required: boolean
          deposit_type: Database["public"]["Enums"]["deposit_type"] | null
          deposit_value: number | null
          id: string
          lat: number
          lng: number
          locality_id: string
          logo_path: string | null
          name: string
          owner_id: string
          payment_alias: string | null
          payment_link: string | null
          phone: string
          refund_policy: Database["public"]["Enums"]["refund_policy"]
          status: Database["public"]["Enums"]["venue_status"]
          status_changed_at: string | null
          status_reason: string | null
          updated_at: string
          whatsapp_template: string | null
        }
        Insert: {
          address: string
          allow_full_payment?: boolean
          allow_pay_at_venue?: boolean
          billing_hidden?: boolean
          cancel_limit_hours?: number
          club_slug?: string | null
          extras_payment?: string
          cover_path?: string | null
          created_at?: string
          deposit_required?: boolean
          deposit_type?: Database["public"]["Enums"]["deposit_type"] | null
          deposit_value?: number | null
          id?: string
          lat: number
          lng: number
          locality_id: string
          logo_path?: string | null
          name: string
          owner_id: string
          payment_alias?: string | null
          payment_link?: string | null
          phone: string
          refund_policy?: Database["public"]["Enums"]["refund_policy"]
          status?: Database["public"]["Enums"]["venue_status"]
          status_changed_at?: string | null
          status_reason?: string | null
          updated_at?: string
          whatsapp_template?: string | null
        }
        Update: {
          address?: string
          allow_full_payment?: boolean
          allow_pay_at_venue?: boolean
          billing_hidden?: boolean
          cancel_limit_hours?: number
          club_slug?: string | null
          extras_payment?: string
          cover_path?: string | null
          created_at?: string
          deposit_required?: boolean
          deposit_type?: Database["public"]["Enums"]["deposit_type"] | null
          deposit_value?: number | null
          id?: string
          lat?: number
          lng?: number
          locality_id?: string
          logo_path?: string | null
          name?: string
          owner_id?: string
          payment_alias?: string | null
          payment_link?: string | null
          phone?: string
          refund_policy?: Database["public"]["Enums"]["refund_policy"]
          status?: Database["public"]["Enums"]["venue_status"]
          status_changed_at?: string | null
          status_reason?: string | null
          updated_at?: string
          whatsapp_template?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "venues_locality_id_fkey"
            columns: ["locality_id"]
            isOneToOne: false
            referencedRelation: "localities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venues_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      venue_subscriptions: {
        Row: {
          cancel_reason: string | null
          cancelled_at: string | null
          contracted_at: string | null
          created_at: string
          grace_ends_at: string | null
          mp_preapproval_id: string | null
          mp_preapproval_status: string | null
          notice_trial_1d_at: string | null
          notice_trial_7d_at: string | null
          paid_until: string
          price_ars: number
          status: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at: string
          trial_started_at: string
          updated_at: string
          venue_id: string
        }
        Insert: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          contracted_at?: string | null
          created_at?: string
          grace_ends_at?: string | null
          mp_preapproval_id?: string | null
          mp_preapproval_status?: string | null
          notice_trial_1d_at?: string | null
          notice_trial_7d_at?: string | null
          paid_until: string
          price_ars?: number
          status?: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at: string
          trial_started_at?: string
          updated_at?: string
          venue_id: string
        }
        Update: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          contracted_at?: string | null
          created_at?: string
          grace_ends_at?: string | null
          mp_preapproval_id?: string | null
          mp_preapproval_status?: string | null
          notice_trial_1d_at?: string | null
          notice_trial_7d_at?: string | null
          paid_until?: string
          price_ars?: number
          status?: Database["public"]["Enums"]["subscription_status"]
          trial_ends_at?: string
          trial_started_at?: string
          updated_at?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venue_subscriptions_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: true
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_payments: {
        Row: {
          amount_ars: number
          covered_from: string | null
          covered_until: string | null
          created_at: string
          created_by: string | null
          id: string
          kind: string
          months: number
          mp_payment_id: string | null
          note: string | null
          raw: Json | null
          status: string
          venue_id: string
        }
        Insert: {
          amount_ars?: number
          covered_from?: string | null
          covered_until?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          months?: number
          mp_payment_id?: string | null
          note?: string | null
          raw?: Json | null
          status: string
          venue_id: string
        }
        Update: {
          amount_ars?: number
          covered_from?: string | null
          covered_until?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          months?: number
          mp_payment_id?: string | null
          note?: string | null
          raw?: Json | null
          status?: string
          venue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_payments_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      venue_members: {
        Row: {
          venue_id: string
          profile_id: string
          role: string
          added_by: string | null
          created_at: string
        }
        Insert: {
          venue_id?: string
          profile_id?: string
          role?: string
          added_by?: string | null
          created_at?: string
        }
        Update: {
          venue_id?: string
          profile_id?: string
          role?: string
          added_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      venue_invites: {
        Row: {
          id: string
          venue_id: string
          email: string
          role: string
          invited_by: string | null
          created_at: string
          accepted_at: string | null
          accepted_by: string | null
          revoked_at: string | null
        }
        Insert: {
          id?: string
          venue_id?: string
          email?: string
          role?: string
          invited_by?: string | null
          created_at?: string
          accepted_at?: string | null
          accepted_by?: string | null
          revoked_at?: string | null
        }
        Update: {
          id?: string
          venue_id?: string
          email?: string
          role?: string
          invited_by?: string | null
          created_at?: string
          accepted_at?: string | null
          accepted_by?: string | null
          revoked_at?: string | null
        }
        Relationships: []
      }
      products: {
        Row: {
          id: string
          venue_id: string
          name: string
          price: number
          stock: number | null
          low_at: number
          photo_path: string | null
          show_in_app: boolean
          deleted_at: string | null
          created_by: string | null
          created_at: string
          updated_by: string | null
          updated_at: string
        }
        Insert: {
          id?: string
          venue_id?: string
          name?: string
          price?: number
          stock?: number | null
          low_at?: number
          photo_path?: string | null
          show_in_app?: boolean
          deleted_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_by?: string | null
          updated_at?: string
        }
        Update: {
          id?: string
          venue_id?: string
          name?: string
          price?: number
          stock?: number | null
          low_at?: number
          photo_path?: string | null
          show_in_app?: boolean
          deleted_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_by?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      sales: {
        Row: {
          id: string
          venue_id: string
          source: string
          method: string
          booking_id: string | null
          total: number
          paid_at: string | null
          paid_method: string | null
          created_by: string | null
          created_at: string
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          id?: string
          venue_id?: string
          source?: string
          method?: string
          booking_id?: string | null
          total?: number
          paid_at?: string | null
          paid_method?: string | null
          created_by?: string | null
          created_at?: string
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          id?: string
          venue_id?: string
          source?: string
          method?: string
          booking_id?: string | null
          total?: number
          paid_at?: string | null
          paid_method?: string | null
          created_by?: string | null
          created_at?: string
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [{ foreignKeyName: "sales_booking_id_fkey"; columns: ["booking_id"]; isOneToOne: false; referencedRelation: "bookings"; referencedColumns: ["id"] }]
      }
      sale_items: {
        Row: {
          id: string
          sale_id: string
          product_id: string | null
          name: string
          unit_price: number
          qty: number
        }
        Insert: {
          id?: string
          sale_id?: string
          product_id?: string | null
          name?: string
          unit_price?: number
          qty?: number
        }
        Update: {
          id?: string
          sale_id?: string
          product_id?: string | null
          name?: string
          unit_price?: number
          qty?: number
        }
        Relationships: [{ foreignKeyName: "sale_items_sale_id_fkey"; columns: ["sale_id"]; isOneToOne: false; referencedRelation: "sales"; referencedColumns: ["id"] }]
      }
      stock_movements: {
        Row: {
          id: string
          venue_id: string
          product_id: string
          delta: number
          stock_after: number | null
          reason: string
          sale_id: string | null
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          venue_id?: string
          product_id?: string
          delta?: number
          stock_after?: number | null
          reason?: string
          sale_id?: string | null
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          venue_id?: string
          product_id?: string
          delta?: number
          stock_after?: number | null
          reason?: string
          sale_id?: string | null
          created_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      webhook_events: {
        Row: {
          event_id: string
          id: string
          payload: Json
          processed_at: string
          provider: string
          received_at: string
          status: string
        }
        Insert: {
          event_id: string
          id?: string
          payload?: Json
          processed_at?: string
          provider: string
          received_at?: string
          status?: string
        }
        Update: {
          event_id?: string
          id?: string
          payload?: Json
          processed_at?: string
          provider?: string
          received_at?: string
          status?: string
        }
        Relationships: []
      }
      tournaments: {
        Row: {
          id: string
          venue_id: string
          name: string
          rama: string
          cat_min: number
          cat_max: number
          start_date: string
          end_date: string
          capacity: number
          price: number
          flyer_path: string | null
          closed: boolean
          created_by: string | null
          created_at: string
          updated_at: string
          deleted_at: string | null
        }
        Insert: {
          id?: string
          venue_id?: string
          name?: string
          rama?: string
          cat_min?: number
          cat_max?: number
          start_date?: string
          end_date?: string
          capacity?: number
          price?: number
          flyer_path?: string | null
          closed?: boolean
          created_by?: string | null
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
        }
        Update: {
          id?: string
          venue_id?: string
          name?: string
          rama?: string
          cat_min?: number
          cat_max?: number
          start_date?: string
          end_date?: string
          capacity?: number
          price?: number
          flyer_path?: string | null
          closed?: boolean
          created_by?: string | null
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
        }
        Relationships: [{ foreignKeyName: "tournaments_venue_id_fkey"; columns: ["venue_id"]; isOneToOne: false; referencedRelation: "venues"; referencedColumns: ["id"] }]
      }
      tournament_teams: {
        Row: {
          id: string
          tournament_id: string
          venue_id: string
          player1: string
          player2: string
          phone: string
          category: number
          paid_at: string | null
          paid_method: string | null
          paid_amount: number | null
          paid_by: string | null
          created_by: string | null
          created_at: string
          removed_at: string | null
          removed_by: string | null
        }
        Insert: {
          id?: string
          tournament_id?: string
          venue_id?: string
          player1?: string
          player2?: string
          phone?: string
          category?: number
          paid_at?: string | null
          paid_method?: string | null
          paid_amount?: number | null
          paid_by?: string | null
          created_by?: string | null
          created_at?: string
          removed_at?: string | null
          removed_by?: string | null
        }
        Update: {
          id?: string
          tournament_id?: string
          venue_id?: string
          player1?: string
          player2?: string
          phone?: string
          category?: number
          paid_at?: string | null
          paid_method?: string | null
          paid_amount?: number | null
          paid_by?: string | null
          created_by?: string | null
          created_at?: string
          removed_at?: string | null
          removed_by?: string | null
        }
        Relationships: [{ foreignKeyName: "tournament_teams_tournament_id_fkey"; columns: ["tournament_id"]; isOneToOne: false; referencedRelation: "tournaments"; referencedColumns: ["id"] }, { foreignKeyName: "tournament_teams_venue_id_fkey"; columns: ["venue_id"]; isOneToOne: false; referencedRelation: "venues"; referencedColumns: ["id"] }]
      }
      ranking_players: {
        Row: {
          id: string
          venue_id: string
          rama: string
          name: string
          category: number
          points: number
          wins: Json
          created_at: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          id?: string
          venue_id?: string
          rama?: string
          name?: string
          category?: number
          points?: number
          wins?: Json
          created_at?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          venue_id?: string
          rama?: string
          name?: string
          category?: number
          points?: number
          wins?: Json
          created_at?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [{ foreignKeyName: "ranking_players_venue_id_fkey"; columns: ["venue_id"]; isOneToOne: false; referencedRelation: "venues"; referencedColumns: ["id"] }]
      }
      classes: {
        Row: {
          id: string
          venue_id: string
          court_id: string
          name: string
          days: number[]
          start_time: string
          end_time: string
          capacity: number
          taken: number
          price: number
          coach_name: string
          coach_phone: string
          created_by: string | null
          created_at: string
          updated_at: string
          deleted_at: string | null
        }
        Insert: {
          id?: string
          venue_id?: string
          court_id?: string
          name?: string
          days?: number[]
          start_time?: string
          end_time?: string
          capacity?: number
          taken?: number
          price?: number
          coach_name?: string
          coach_phone?: string
          created_by?: string | null
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
        }
        Update: {
          id?: string
          venue_id?: string
          court_id?: string
          name?: string
          days?: number[]
          start_time?: string
          end_time?: string
          capacity?: number
          taken?: number
          price?: number
          coach_name?: string
          coach_phone?: string
          created_by?: string | null
          created_at?: string
          updated_at?: string
          deleted_at?: string | null
        }
        Relationships: [{ foreignKeyName: "classes_venue_id_fkey"; columns: ["venue_id"]; isOneToOne: false; referencedRelation: "venues"; referencedColumns: ["id"] }, { foreignKeyName: "classes_court_id_fkey"; columns: ["court_id"]; isOneToOne: false; referencedRelation: "courts"; referencedColumns: ["id"] }]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      tournament_spots: { Args: { p_ids: string[] }; Returns: { tournament_id: string; taken: number }[] }
      panel_save_tournament: { Args: { p_venue_id: string; p_id: string | null; p_name: string; p_rama: string; p_cat_min: number; p_cat_max: number; p_start_date: string; p_end_date: string; p_capacity: number; p_price: number; p_flyer_path: string | null; p_keep_flyer: boolean }; Returns: Json }
      panel_delete_tournament: { Args: { p_id: string }; Returns: Json }
      panel_close_tournament: { Args: { p_id: string; p_closed: boolean }; Returns: Json }
      panel_add_team: { Args: { p_tournament_id: string; p_player1: string; p_player2: string; p_phone: string; p_category: number }; Returns: Json }
      tournament_register: { Args: { p_tournament_id: string; p_player1: string; p_player2: string; p_phone: string; p_category: number }; Returns: Json }
      panel_team_paid: { Args: { p_team_id: string; p_paid: boolean; p_method?: string }; Returns: Json }
      panel_move_team: { Args: { p_team_id: string; p_category: number; p_target: string | null; p_remove: boolean }; Returns: Json }
      panel_remove_team: { Args: { p_team_id: string }; Returns: Json }
      panel_save_ranking_player: { Args: { p_venue_id: string; p_id: string | null; p_rama: string; p_name: string; p_category: number; p_points: number; p_wins: Json }; Returns: Json }
      panel_delete_ranking_player: { Args: { p_id: string }; Returns: Json }
      panel_save_class: { Args: { p_venue_id: string; p_id: string | null; p_court_id: string; p_name: string; p_days: number[]; p_start_time: string; p_end_time: string; p_capacity: number; p_taken: number; p_price: number; p_coach_name: string; p_coach_phone: string }; Returns: Json }
      panel_class_taken: { Args: { p_id: string; p_delta: number }; Returns: Json }
      panel_delete_class: { Args: { p_id: string }; Returns: Json }
      panel_class_topup: { Args: { p_venue_id: string }; Returns: Json }
      _validate_booking_slot: {
        Args: {
          p_court_id: string
          p_customer_name: string
          p_customer_phone: string
          p_end: string
          p_start: string
          p_venue_id: string
        }
        Returns: {
          error_code: string
          norm_name: string
          norm_phone: string
          price_total: number
          r_allow_full: boolean
          r_allow_pay_venue: boolean
          r_dep_type: string
          r_dep_value: number
          r_deposit_required: boolean
        }[]
      }
      auth_role: {
        Args: never
        Returns: Database["public"]["Enums"]["user_role"]
      }
      cancel_booking_by_token: {
        Args: { p_cancel_token: string }
        Returns: Json
      }
      create_booking: {
        Args: {
          p_court_id: string
          p_customer_name: string
          p_customer_phone: string
          p_end: string
          p_start: string
          p_venue_id: string
        }
        Returns: Json
      }
      create_booking_hold: {
        Args: {
          p_court_id: string
          p_customer_name: string
          p_customer_phone: string
          p_end: string
          p_payment_type: string
          p_start: string
          p_venue_id: string
        }
        Returns: Json
      }
      is_superadmin: { Args: Record<PropertyKey, never>; Returns: boolean }
      superadmin_venues: {
        Args: { p_status?: string | null }
        Returns: {
          id: string
          name: string
          status: string
          status_reason: string | null
          status_changed_at: string | null
          owner_id: string
          owner_email: string | null
          phone: string
          locality_name: string | null
          created_at: string
          mp_connected: boolean
          courts_count: number
        }[]
      }
      subscription_set_preapproval: {
        Args: { p_venue_id: string; p_preapproval_id: string; p_mp_status: string }
        Returns: Json
      }
      subscription_record_mp_payment: {
        Args: { p_venue_id: string; p_mp_payment_id: string; p_status: string; p_amount: number; p_raw?: Json | null }
        Returns: Json
      }
      subscription_mark_refunded: {
        Args: { p_mp_payment_id: string; p_raw?: Json | null }
        Returns: Json
      }
      owner_cancel_subscription: { Args: { p_venue_id: string }; Returns: Json }
      owner_withdraw_subscription: { Args: { p_venue_id: string }; Returns: Json }
      superadmin_subscriptions: {
        Args: Record<PropertyKey, never>
        Returns: {
          venue_id: string
          status: string
          price_ars: number
          trial_ends_at: string
          paid_until: string
          grace_ends_at: string | null
          billing_hidden: boolean
          mp_subscribed: boolean | null
          last_payment_at: string | null
        }[]
      }
      superadmin_subscription_credit: {
        Args: { p_venue_id: string; p_kind: string; p_months: number; p_amount?: number; p_note?: string | null }
        Returns: Json
      }
      superadmin_subscription_set_price: {
        Args: { p_venue_id: string; p_price: number }
        Returns: Json
      }
      superadmin_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      superadmin_set_venue_status: {
        Args: { p_venue_id: string; p_action: string; p_reason?: string | null }
        Returns: Json
      }
      rate_limit_hit: {
        Args: {
          p_bucket: string
          p_key_hash: string
          p_max: number
          p_window_seconds: number
        }
        Returns: boolean
      }
      confirm_order_payment: {
        Args: {
          p_booking_id: string
          p_mp_order_id: string
          p_mp_payment_id: string
          p_amount: number
          p_raw?: Json
        }
        Returns: Json
      }
      // 032: equipo, stock y caja
      is_venue_member: { Args: { p_venue_id: string }; Returns: boolean }
      is_venue_owner: { Args: { p_venue_id: string }; Returns: boolean }
      accept_my_invites: { Args: never; Returns: number }
      panel_team: { Args: { p_venue_id: string }; Returns: Json }
      panel_member_names: { Args: { p_venue_id: string }; Returns: { profile_id: string; name: string }[] }
      panel_invite_member: { Args: { p_venue_id: string; p_email: string }; Returns: Json }
      panel_revoke_invite: { Args: { p_invite_id: string }; Returns: Json }
      panel_remove_member: { Args: { p_venue_id: string; p_profile_id: string }; Returns: Json }
      panel_save_product: {
        Args: { p_venue_id: string; p_product_id: string | null; p_name: string; p_price: number; p_stock: number | null; p_show_in_app: boolean; p_photo_path?: string | null; p_keep_photo?: boolean }
        Returns: Json
      }
      panel_delete_product: { Args: { p_venue_id: string; p_product_id: string }; Returns: Json }
      panel_restore_product: { Args: { p_venue_id: string; p_product_id: string }; Returns: Json }
      panel_sell: { Args: { p_venue_id: string; p_items: Json; p_method: string; p_booking_id?: string | null }; Returns: Json }
      panel_undo_sale: { Args: { p_sale_id: string }; Returns: Json }
      booking_add_extras: { Args: { p_booking_id: string; p_items: Json }; Returns: Json }
      expire_stale_holds: { Args: never; Returns: undefined }
      get_booking_by_token: { Args: { p_cancel_token: string }; Returns: Json }
      get_court_availability: {
        Args: { p_court_id: string; p_from: string; p_to: string }
        Returns: {
          period: unknown
        }[]
      }
      push_send_cron: { Args: never; Returns: undefined }
    }
    Enums: {
      booking_kind: "booking" | "block"
      booking_source: "app" | "manual"
      booking_status:
        | "hold"
        | "confirmed"
        | "cancelled"
        | "expired"
        | "completed"
        | "no_show"
      deposit_type: "fixed" | "percent"
      notification_status: "pending" | "sent" | "failed" | "discarded"
      payment_status: "unpaid" | "deposit_paid" | "paid" | "refunded"
      payment_type: "deposit" | "full"
      refund_policy: "full" | "none"
      subscription_status: "trial" | "active" | "grace" | "expired" | "cancelled"
      user_role: "owner" | "superadmin"
      venue_status: "pending" | "approved" | "suspended" | "rejected"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      booking_kind: ["booking", "block"],
      booking_source: ["app", "manual"],
      booking_status: [
        "hold",
        "confirmed",
        "cancelled",
        "expired",
        "completed",
        "no_show",
      ],
      deposit_type: ["fixed", "percent"],
      notification_status: ["pending", "sent", "failed", "discarded"],
      payment_status: ["unpaid", "deposit_paid", "paid", "refunded"],
      payment_type: ["deposit", "full"],
      refund_policy: ["full", "none"],
      subscription_status: ["trial", "active", "grace", "expired", "cancelled"],
      user_role: ["owner", "superadmin"],
      venue_status: ["pending", "approved", "suspended", "rejected"],
    },
  },
} as const
